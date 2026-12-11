import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Container,
  DataTable,
  Heading,
  IconButton,
  Text,
  Toaster,
  createDataTableColumnHelper,
  useDataTable,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import { ArrowPath, ArrowUpRightMini } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { ModuleGate } from "../../components/permission-gate"
import { useDistributionLookups } from "../../hooks/use-distribution-lookups"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * The stock ledger — every movement of goods, and what caused it.
 *
 * **Movements, not documents.** A dispatch note is an instruction ("send 200
 * packets to Store 2"); the movements are its effect ("-200 here, +200 there").
 * The document layer answers "who decided this and was it approved"; this
 * answers "what actually moved". They are separate records of the same event,
 * and only this one is guaranteed to exist — stock can move by adjustment or
 * wastage with no document behind it at all.
 *
 * That makes this the screen that can honestly answer "where did the stock go?"
 *
 * Read-only by construction. `/admin/stock-movements` has no POST, PUT, PATCH
 * or DELETE (see its docstring): movements are written by the workflows that
 * move stock, and a correction is a compensating row rather than an edit.
 */

interface StockMovement {
  id: string
  inventory_item_id: string
  location_id: string
  quantity: number
  movement_type: string
  reference_type: string | null
  reference_id: string | null
  occurred_at: string
  reason: string | null
}

interface MovementsResponse {
  stock_movements: StockMovement[]
  count: number
}

/** One row: a movement with its ids resolved to names. */
interface MovementRow extends StockMovement {
  item: string
  location: string
  /** Signed, so sorting orders receipts against issues sensibly. */
  signed_quantity: number
}

/**
 * How each movement type reads to a buyer, and which way it runs.
 *
 * The raw enum values are the vocabulary of the engine, not of the person
 * reading the screen — "indent_issue" does not say "went out to a store".
 */
const MOVEMENT_LABELS: Record<
  string,
  { label: string; flow: string; tone: "green" | "orange" | "red" | "grey" }
> = {
  po_receipt: {
    label: "Vendor receipt",
    flow: "vendor to warehouse",
    tone: "green",
  },
  grn_receipt: {
    label: "Received",
    flow: "into this location",
    tone: "green",
  },
  indent_issue: {
    label: "Issued",
    flow: "warehouse to store",
    tone: "orange",
  },
  wastage: { label: "Wastage", flow: "written off", tone: "red" },
  adjustment: { label: "Adjustment", flow: "stock correction", tone: "grey" },
}

const describe = (type: string) =>
  MOVEMENT_LABELS[type] ?? { label: type, flow: "", tone: "grey" as const }

/** Issues and write-offs leave; everything else arrives. */
const OUTWARD = new Set(["indent_issue", "wastage"])

const columnHelper = createDataTableColumnHelper<MovementRow>()

const filterDefinitions: FilterDefinition[] = [
  {
    field: "item",
    label: "Item",
    type: "text",
    placeholder: "Filter by item...",
  },
  {
    field: "location",
    label: "Location",
    type: "text",
    placeholder: "Filter by location...",
  },
  {
    field: "movement_type",
    label: "Movement",
    type: "select",
    options: [
      { label: "Vendor receipt", value: "po_receipt" },
      { label: "Received", value: "grn_receipt" },
      { label: "Issued to store", value: "indent_issue" },
      { label: "Wastage", value: "wastage" },
      { label: "Adjustment", value: "adjustment" },
    ],
  },
]

const StockMovementsPage = () => {
  const { locationName, itemName, loading: lookupsLoading } =
    useDistributionLookups()

  const [movements, setMovements] = useState<StockMovement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 50,
  })

  const fetchMovements = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      // The API caps at 1000. Fetching the maximum once and paging client-side
      // keeps filtering instant across the whole ledger; if this outgrows the
      // cap the answer is server-side paging, not a larger number.
      // `order=desc` matters as much as the limit. The API defaults to oldest
      // first so a running balance reads down the page; with more movements
      // than the cap that silently returns the OLDEST 1000, which is why this
      // screen looked frozen while receipts were being recorded.
      const response = await fetch(
        "/admin/stock-movements?limit=1000&order=desc",
        {
          credentials: "include",
        }
      )
      if (!response.ok) {
        throw new Error("Could not load the stock ledger")
      }
      const data: MovementsResponse = await response.json()
      setMovements(data.stock_movements ?? [])
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not load the stock ledger"
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchMovements()
  }, [fetchMovements])

  const rows = useMemo<MovementRow[]>(
    () =>
      movements.map((movement) => ({
        ...movement,
        item: itemName(movement.inventory_item_id),
        location: locationName(movement.location_id),
        // The table stores magnitude and direction separately, so the sign is
        // derived here rather than assumed to be in the stored quantity.
        signed_quantity: OUTWARD.has(movement.movement_type)
          ? -Math.abs(Number(movement.quantity))
          : Number(movement.quantity),
      })),
    [movements, itemName, locationName]
  )

  const columns = useMemo(
    () => [
      columnHelper.accessor("occurred_at", {
        header: "Date",
        enableSorting: true,
        sortLabel: "Date",
        cell: ({ getValue }) => {
          const value = getValue()
          if (!value) {
            return <Text className="text-ui-fg-muted">—</Text>
          }
          // The business date, not the entry time. The API is explicit that
          // `occurred_at` is when the stock moved, which can differ from when
          // somebody recorded it.
          return (
            <Text className="tabular-nums">
              {new Date(value).toLocaleDateString()}
            </Text>
          )
        },
      }),
      columnHelper.accessor("item", {
        header: "Item",
        enableSorting: true,
        sortLabel: "Item",
      }),
      columnHelper.accessor("location", {
        header: "Location",
        enableSorting: true,
        sortLabel: "Location",
      }),
      columnHelper.accessor("movement_type", {
        header: "Movement",
        enableSorting: true,
        sortLabel: "Movement",
        cell: ({ getValue }) => {
          const { label, flow, tone } = describe(getValue())
          return (
            <div className="flex flex-col gap-y-0.5">
              <Badge size="2xsmall" color={tone}>
                {label}
              </Badge>
              {flow && (
                <Text size="small" className="text-ui-fg-subtle">
                  {flow}
                </Text>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor("signed_quantity", {
        header: "Quantity",
        enableSorting: true,
        sortLabel: "Quantity",
        cell: ({ getValue }) => {
          const value = getValue()
          return (
            <Text
              className={`tabular-nums ${
                value < 0 ? "text-ui-fg-error" : "text-ui-fg-base"
              }`}
            >
              {value > 0 ? `+${value}` : value}
            </Text>
          )
        },
      }),
      columnHelper.accessor("reason", {
        header: "Cause",
        cell: ({ row }) => {
          const { reason, reference_type, reference_id } = row.original
          if (reason) {
            return <Text size="small">{reason}</Text>
          }
          if (reference_type) {
            // Named rather than linked: most references point at documents the
            // seed never created, and a link that 404s is worse than a label.
            return (
              <Text size="small" className="text-ui-fg-subtle">
                {reference_type}
                {reference_id ? ` · ${reference_id.slice(-8)}` : ""}
              </Text>
            )
          }
          return <Text className="text-ui-fg-muted">—</Text>
        },
      }),
    ],
    []
  )

  const processed = useMemo(
    () =>
      applyTableFilters(rows, {
        search,
        searchFields: ["item", "location", "movement_type"],
        filtering,
        sorting,
      })
        // Most recent first when the user has not chosen a sort. The API
        // returns oldest-first so a running balance reads down the page; a
        // ledger being browsed is read from the present backwards.
        .sort((a, b) =>
          sorting
            ? 0
            : new Date(b.occurred_at).getTime() -
              new Date(a.occurred_at).getTime()
        ),
    [rows, search, filtering, sorting]
  )

  /** Filtering happens across the whole ledger, so paging is applied after. */
  const paged = useMemo(() => {
    const start = pagination.pageIndex * pagination.pageSize
    return processed.slice(start, start + pagination.pageSize)
  }, [processed, pagination])

  const table = useDataTable({
    data: paged,
    columns,
    getRowId: (row) => row.id,
    rowCount: processed.length,
    isLoading: loading || lookupsLoading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  const summary = useMemo(() => {
    const received = rows.filter(
      (row) =>
        row.movement_type === "grn_receipt" || row.movement_type === "po_receipt"
    ).length
    const issued = rows.filter(
      (row) => row.movement_type === "indent_issue"
    ).length
    return { received, issued, total: rows.length }
  }, [rows])

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Stock Ledger</Heading>
          <Text className="text-ui-fg-subtle">
            {summary.total === 0
              ? "No stock has moved yet"
              : `${summary.total} movements · ${summary.received} received · ${summary.issued} issued to stores`}
          </Text>
        </div>
        <IconButton variant="transparent" onClick={() => void fetchMovements()}>
          <ArrowPath />
        </IconButton>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-3 px-6 py-8">
          <Text className="text-ui-fg-error">{error}</Text>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="item"
            searchPlaceholder="Search the ledger..."
            savedViewsKey="stock-movements-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Stock Ledger",
  icon: ArrowUpRightMini,
})

const StockMovementsPageGated = () => (
  <ModuleGate resource="stock_movement" label="Stock Ledger">
    <StockMovementsPage />
  </ModuleGate>
)

export default StockMovementsPageGated
