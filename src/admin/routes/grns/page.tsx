import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Container,
  DataTable,
  Heading,
  IconButton,
  Text,
  createDataTableColumnHelper,
  useDataTable,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import { ArrowPath, TruckFast } from "@medusajs/icons"
import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { ModuleGate } from "../../components/permission-gate"
import { useDistributionLookups } from "../../hooks/use-distribution-lookups"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * Dispatch notes — warehouse → store (F4.1 FR-14…FR-18).
 *
 * There is no "create" action here. A GRN comes into existence by dispatching an
 * indent, from the indent's own page: the document, the stock movement and the
 * ledger entry are one act, and a create button here would imply a GRN can exist
 * before stock has moved.
 *
 * A warehouse push (FR-18) — stock sent without a store request — is supported by
 * the API but has no screen yet; it needs a source/destination picker that only
 * makes sense once the locations screen exists (Phase 3).
 */

interface GrnLineSummary {
  inventory_item_id: string
  quantity_dispatched: number
}

interface Grn {
  id: string
  /** Returned with the list so the contents are visible without opening it. */
  lines?: GrnLineSummary[]
  grn_number: string
  indent_id: string | null
  from_location_id: string
  to_location_id: string
  status: string
  dispatched_at: string
  dispatched_by: string
  received_at: string | null
  received_by: string | null
  vehicle_ref: string | null
}

interface GrnsResponse {
  grns: Grn[]
  count: number
}

const statusColors: Record<
  string,
  "green" | "blue" | "orange" | "red" | "grey" | "purple"
> = {
  dispatched: "blue",
  in_transit: "orange",
  received: "green",
  partially_received: "orange",
  cancelled: "red",
}

const formatDate = (value: string | null): string =>
  value ? new Date(value).toLocaleDateString() : "—"

const columnHelper = createDataTableColumnHelper<
  Grn & { from_name: string; to_name: string }
>()

const filterDefinitions: FilterDefinition[] = [
  {
    field: "grn_number",
    label: "GRN No.",
    type: "text",
    placeholder: "Filter by GRN number...",
  },
  {
    field: "status",
    label: "Status",
    type: "select",
    options: [
      { label: "Dispatched", value: "dispatched" },
      { label: "In Transit", value: "in_transit" },
      { label: "Received", value: "received" },
      { label: "Partially Received", value: "partially_received" },
      { label: "Cancelled", value: "cancelled" },
    ],
  },
  {
    field: "dispatched_at",
    label: "Dispatched",
    type: "date",
  },
]

const GrnsPage = () => {
  const navigate = useNavigate()
  const { locationName, itemName, loading: lookupsLoading } =
    useDistributionLookups()

  const [grns, setGrns] = useState<Grn[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })

  const fetchGrns = async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        limit: String(pagination.pageSize),
        offset: String(pagination.pageIndex * pagination.pageSize),
      })

      const response = await fetch(`/admin/grns?${params}`, {
        credentials: "include",
      })
      if (!response.ok) {
        throw new Error("Could not load dispatch notes")
      }

      const data: GrnsResponse = await response.json()
      setGrns(data.grns)
      setCount(data.count)
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load dispatch notes"
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchGrns()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.pageIndex, pagination.pageSize])

  const columns = useMemo(
    () => [
      columnHelper.accessor("grn_number", {
        header: "GRN No.",
        enableSorting: true,
        sortLabel: "GRN No.",
        cell: ({ getValue, row }) => (
          <Link
            to={`/grns/${row.original.id}`}
            className="text-ui-fg-interactive hover:underline"
          >
            {getValue()}
          </Link>
        ),
      }),
      columnHelper.accessor("from_name", {
        header: "From",
        enableSorting: true,
        sortLabel: "From",
      }),
      columnHelper.accessor("to_name", {
        header: "To",
        enableSorting: true,
        sortLabel: "To",
      }),
      columnHelper.accessor("status", {
        header: "Status",
        enableSorting: true,
        sortLabel: "Status",
        cell: ({ getValue }) => (
          <Badge color={statusColors[getValue()] ?? "grey"}>
            {getValue().replace(/_/g, " ")}
          </Badge>
        ),
      }),
      columnHelper.accessor("dispatched_at", {
        header: "Dispatched",
        enableSorting: true,
        sortLabel: "Dispatched",
        cell: ({ getValue }) => formatDate(getValue()),
      }),
      columnHelper.accessor("received_at", {
        header: "Received",
        enableSorting: true,
        sortLabel: "Received",
        cell: ({ getValue }) => formatDate(getValue()),
      }),
      columnHelper.display({
        id: "contents",
        header: "Contents",
        cell: ({ row }) => {
          const lines = row.original.lines ?? []
          if (lines.length === 0) {
            return <Text className="text-ui-fg-muted">—</Text>
          }
          const units = lines.reduce(
            (sum, line) => sum + Number(line.quantity_dispatched ?? 0),
            0
          )
          // The first item names the delivery; the rest are counted. A dispatch
          // of seven lines cannot be listed in a table cell, but "Lay's +6
          // more" is enough to recognise the note without opening it.
          const first = itemName(lines[0].inventory_item_id)
          return (
            <div className="flex flex-col gap-y-0.5">
              <Text size="small">
                {first}
                {lines.length > 1 && (
                  <span className="text-ui-fg-subtle">
                    {" "}
                    +{lines.length - 1} more
                  </span>
                )}
              </Text>
              <Text size="small" className="text-ui-fg-subtle tabular-nums">
                {lines.length} {lines.length === 1 ? "line" : "lines"} ·{" "}
                {units} units
              </Text>
            </div>
          )
        },
      }),
      columnHelper.accessor("indent_id", {
        header: "Against",
        cell: ({ getValue }) =>
          getValue() ? (
            <Link
              to={`/indents/${getValue()}`}
              className="text-ui-fg-interactive hover:underline"
            >
              Indent
            </Link>
          ) : (
            // FR-18: a warehouse push has no originating request.
            <Text className="text-ui-fg-muted">Push</Text>
          ),
      }),
    ],
    [itemName]
  )

  const rows = useMemo(
    () =>
      grns.map((grn) => ({
        ...grn,
        from_name: locationName(grn.from_location_id),
        to_name: locationName(grn.to_location_id),
      })),
    [grns, locationName]
  )

  const processed = useMemo(
    () =>
      applyTableFilters(rows, {
        search,
        searchFields: ["grn_number", "from_name", "to_name", "status"],
        filtering,
        sorting,
      }),
    [rows, search, filtering, sorting]
  )

  const table = useDataTable({
    data: processed,
    columns,
    getRowId: (row) => row.id,
    rowCount: count,
    isLoading: loading || lookupsLoading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => navigate(`/grns/${row.id}`),
  })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Dispatch &amp; Receipt</Heading>
          <Text className="text-ui-fg-subtle">
            Stock movements from the warehouse to stores. Dispatch from an approved
            indent
          </Text>
        </div>
        <IconButton variant="transparent" onClick={fetchGrns}>
          <ArrowPath />
        </IconButton>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-3 px-6 py-8">
          <Text className="text-ui-fg-error">{error}</Text>
          <button
            type="button"
            className="text-ui-fg-interactive hover:underline"
            onClick={fetchGrns}
          >
            Retry
          </button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="grn_number"
            searchPlaceholder="Search dispatch notes..."
            savedViewsKey="grns-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Dispatch & Receipt",
  icon: TruckFast,
})

const GrnsPageGated = () => (
  <ModuleGate resource="grn" label="Dispatch & Receipt">
    <GrnsPage />
  </ModuleGate>
)

export default GrnsPageGated
