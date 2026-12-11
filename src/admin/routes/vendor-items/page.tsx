import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  DataTable,
  Heading,
  IconButton,
  Text,
  createDataTableColumnHelper,
  Toaster,
  useDataTable,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import { ArrowPath, PlusMini, Tag } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { unwrapRow } from "../../lib/unwrap-row"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { useDistributionLookups } from "../../hooks/use-distribution-lookups"
import type { FilterDefinition } from "../../types/data-grid.types"
import {
  effectiveLeadTime,
  explainSelection,
  isLeadTimeProven,
  selectVendor,
  type SourcingCandidate,
} from "../../../modules/pom/vendor-selection"
import { SourcingDrawer } from "./sourcing-drawer"

/**
 * Item sourcing — which vendor supplies what, on what terms (F5.1 J4, S-08).
 *
 * **The matrix answers "what is unsourced?"** — the question the item-first and
 * vendor-first views cannot. An item with no eligible vendor produces a
 * `no_vendor` suggestion the buyer can do nothing about, so surfacing those
 * first is the point of this screen existing.
 *
 * Selection is computed by the same pure ladder the engine uses
 * (`vendor-selection.ts`). Explaining the choice with different logic from the
 * code that makes it would eventually be a lie.
 */

interface VendorItemRow {
  id: string
  vendor_id: string
  inventory_item_id: string
  vendor_sku: string | null
  unit_price: number | null
  currency: string | null
  lead_time_days: number | null
  min_order_quantity: number | null
  order_multiple: number | null
  case_pack_size: number | null
  pallet_size: number | null
  priority_rank: number | null
  contract_id: string | null
  is_preferred: boolean
  is_active: boolean
}

interface VendorRow {
  id: string
  name: string
  status: string
  lead_time_days: number
  lead_time_stddev_days: number | null
  lead_time_observation_count: number
}

/** One row of the matrix: an item, and how it is sourced. */
interface MatrixRow {
  inventory_item_id: string
  item: string
  vendor_count: number
  chosen_vendor: string
  deciding: string
  lead_time: string
  proven: "proven" | "unproven" | "—"
  /** Measured standard deviation in days; null when never measured. */
  spread_days: number | null
  observations: number
  excluded_count: number
  /** Sorts unsourced items to the top by default. */
  sourced: boolean
}

const columnHelper = createDataTableColumnHelper<MatrixRow>()

const filterDefinitions: FilterDefinition[] = [
  {
    field: "item",
    label: "Item",
    type: "text",
    placeholder: "Filter by item…",
  },
  {
    field: "sourced",
    label: "Sourcing",
    type: "select",
    options: [
      { label: "Sourced", value: "true" },
      { label: "Unsourced", value: "false" },
    ],
  },
]

const VendorItemsPage = () => {
  const { items, itemName, loading: lookupsLoading } = useDistributionLookups()

  const [mappings, setMappings] = useState<VendorItemRow[]>([])
  const [vendors, setVendors] = useState<VendorRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{
    itemId: string
    mapping: VendorItemRow | null
    /** Arrived via "?map=" — the request was to add, not to view. */
    openForm?: boolean
  } | null>(null)

  /*
   * Opens straight onto an item when arrived from its detail page
   * ("?map=<id>"). Without this the "Add a vendor" prompt there landed on a
   * bare list and left the user to find the row they had just left.
   *
   * Waits for `items` so the modal can resolve a name rather than flashing an
   * id, and runs once — clearing the param stops a later close from reopening.
   */
  const [searchParams, setSearchParams] = useSearchParams()
  const mapItemId = searchParams.get("map")

  useEffect(() => {
    if (!mapItemId || items.length === 0) {
      return
    }
    setEditing({ itemId: mapItemId, mapping: null, openForm: true })
    setSearchParams({}, { replace: true })
  }, [mapItemId, items.length, setSearchParams])

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })

  const fetchAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [mappingRes, vendorRes] = await Promise.all([
        fetch("/admin/vendor-items?limit=500", { credentials: "include" }),
        fetch("/admin/vendors?limit=200", { credentials: "include" }),
      ])
      if (!mappingRes.ok) {
        throw new Error("Could not load sourcing")
      }

      const mappingData = await mappingRes.json()
      setMappings(mappingData.vendor_items ?? [])

      if (vendorRes.ok) {
        const vendorData = await vendorRes.json()
        setVendors(vendorData.vendors ?? [])
      }
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load sourcing",
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors],
  )

  /** Join a mapping to its vendor so the selection ladder can rank it. */
  const toCandidate = useCallback(
    (mapping: VendorItemRow): SourcingCandidate => {
      const vendor = vendorById.get(mapping.vendor_id)
      return {
        vendor_item_id: mapping.id,
        vendor_id: mapping.vendor_id,
        vendor_name: vendor?.name ?? mapping.vendor_id,
        vendor_status: vendor?.status ?? "active",
        is_active: mapping.is_active,
        is_preferred: mapping.is_preferred,
        priority_rank: mapping.priority_rank,
        // Kept as the exact decimal string the API returned. Converting to a
        // number here would drop digits before the ladder ever compares two
        // prices — the boundary the whole money change exists to close.
        unit_price:
          mapping.unit_price == null ? null : String(mapping.unit_price),
        lead_time_days: mapping.lead_time_days,
        vendor_lead_time_days: Number(vendor?.lead_time_days ?? 0),
        lead_time_stddev_days: vendor?.lead_time_stddev_days ?? null,
        lead_time_observation_count: Number(
          vendor?.lead_time_observation_count ?? 0,
        ),
        contract_id: mapping.contract_id,
        contract_expires_at: null,
        reliability_score: null,
        min_order_quantity: mapping.min_order_quantity,
        order_multiple: mapping.order_multiple,
        case_pack_size: mapping.case_pack_size,
      }
    },
    [vendorById],
  )

  /**
   * Every catalogue item, sourced or not.
   *
   * Built from the ITEM list rather than from the mappings, because an item
   * with no mapping is the row that most needs to appear — and it has no
   * mapping to derive itself from.
   */
  const rows = useMemo<MatrixRow[]>(() => {
    const now = new Date()
    const byItem = new Map<string, VendorItemRow[]>()
    for (const mapping of mappings) {
      byItem.set(mapping.inventory_item_id, [
        ...(byItem.get(mapping.inventory_item_id) ?? []),
        mapping,
      ])
    }

    return items.map((item) => {
      const candidates = (byItem.get(item.id) ?? []).map(toCandidate)
      const selection = selectVendor(candidates, now)

      return {
        inventory_item_id: item.id,
        item: item.sku ?? item.title ?? item.id,
        vendor_count: candidates.length,
        chosen_vendor: selection.chosen?.vendor_name ?? "—",
        deciding: selection.chosen ? explainSelection(selection) : "",
        lead_time: selection.chosen
          ? `${effectiveLeadTime(selection.chosen)}d${
              selection.chosen.lead_time_days != null ? " (item)" : ""
            }`
          : "—",
        proven: selection.chosen
          ? isLeadTimeProven(selection.chosen)
            ? "proven"
            : "unproven"
          : "—",
        /*
         * The measured spread itself, not just the verdict on it. "proven"
         * answers whether to trust the number while withholding the number —
         * and ±1 day against ±4 days is the whole reason one vendor buffers
         * differently from another. Null when never measured.
         */
        spread_days: selection.chosen?.lead_time_stddev_days ?? null,
        observations: selection.chosen
          ? selection.chosen.lead_time_observation_count
          : 0,
        excluded_count: selection.excluded.length,
        sourced: Boolean(selection.chosen),
      }
    })
  }, [items, mappings, toCandidate])

  const columns = useMemo(
    () => [
      columnHelper.accessor("item", {
        header: "Item",
        enableSorting: true,
        sortLabel: "Item",
      }),
      columnHelper.accessor("chosen_vendor", {
        header: "Preferred Vendor",
        enableSorting: true,
        sortLabel: "Preferred Vendor",
        cell: ({ row }) =>
          row.original.sourced ? (
            <Text>{row.original.chosen_vendor}</Text>
          ) : (
            // The row this screen exists for: the engine can do nothing with
            // an unsourced item beyond reporting `no_vendor`.
            <Badge color="red">unsourced</Badge>
          ),
      }),
      columnHelper.accessor("vendor_count", {
        header: "Vendors",
        enableSorting: true,
        sortLabel: "Vendors",
        cell: ({ row }) => (
          <Text className="tabular-nums">
            {row.original.vendor_count}
            {row.original.excluded_count > 0 && (
              <span className="text-ui-fg-subtle">
                {" "}
                ({row.original.excluded_count} excluded)
              </span>
            )}
          </Text>
        ),
      }),
      columnHelper.accessor("lead_time", {
        header: "Lead time",
        enableSorting: true,
        sortLabel: "Lead time",
      }),
      columnHelper.accessor("proven", {
        header: "Spread",
        cell: ({ row }) => {
          const { proven, spread_days, observations } = row.original

          if (proven === "—") {
            return <Text className="text-ui-fg-muted">—</Text>
          }

          // Lead with the measured figure; the badge qualifies how far to
          // trust it. A verdict alone ("proven") tells a buyer nothing about
          // whether to expect the delivery within a day or within four.
          return (
            <div className="flex items-center gap-2">
              {spread_days == null ? (
                <Text className="text-ui-fg-muted">not measured</Text>
              ) : (
                <Text className="tabular-nums">
                  ±{spread_days}d
                  <span className="text-ui-fg-subtle">
                    {" "}
                    · {observations} obs
                  </span>
                </Text>
              )}
              <Badge
                size="2xsmall"
                color={proven === "proven" ? "green" : "orange"}
              >
                {proven}
              </Badge>
            </div>
          )
        },
      }),
    ],
    [],
  )

  const processed = useMemo(
    () =>
      applyTableFilters(rows, {
        search,
        searchFields: ["item", "chosen_vendor"],
        filtering,
        sorting,
      })
        // Unsourced first when the user has not chosen a sort: those are the
        // rows that need action.
        .sort((a, b) => (sorting ? 0 : Number(a.sourced) - Number(b.sourced))),
    [rows, search, filtering, sorting],
  )

  const table = useDataTable({
    data: processed,
    columns,
    getRowId: (row) => row.inventory_item_id,
    // `data` holds the full result set, so the table paginates it
    // itself and derives the total from it.
    manualPagination: false,
    isLoading: loading || lookupsLoading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    /*
     * `row` here is TanStack's Row WRAPPER, not the MatrixRow — the data sits
     * at `row.original`. The @medusajs/ui type says `row: TData`, which is
     * wrong about the runtime, so this reads as correct and silently yields
     * undefined. Every other screen survives it by only touching `row.id`.
     *
     * That undefined became `itemId: ""`, which made `arrivedFromRow` false,
     * so the modal opened its create form on every row click.
     */
    onRowClick: (_event, row) =>
      setEditing({ itemId: unwrapRow(row).inventory_item_id, mapping: null }),
  })

  const unsourced = rows.filter((row) => !row.sourced).length

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Item Sourcing</Heading>
          <Text className="text-ui-fg-subtle">
            {unsourced > 0
              ? `${unsourced} item${unsourced === 1 ? "" : "s"} cannot be ordered — no eligible vendor`
              : "Every item has a vendor the engine can order from"}
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchAll}>
            <ArrowPath />
          </IconButton>
          <PermissionGate resource="vendor_item" action="create">
            <Button
              variant="primary"
              // No item preselected. This used to open on `items[0]`, which
              // meant a global "map a vendor" action silently scoped itself to
              // whichever item happened to sort first — the drawer claimed to be
              // about Lay's when nobody had chosen Lay's.
              onClick={() => setEditing({ itemId: "", mapping: null })}
            >
              <PlusMini />
              Map a Vendor
            </Button>
          </PermissionGate>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-3 px-6 py-8">
          <Text className="text-ui-fg-error">{error}</Text>
          <Button variant="secondary" onClick={fetchAll}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="item"
            searchPlaceholder="Search items…"
            savedViewsKey="vendor-items-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}

      {editing && (
        <SourcingDrawer
          /*
           * Keyed so each item gets a NEW component instance.
           *
           * `showForm` is `useState(!itemId)`, which only runs on mount. Without
           * a key, opening "Map a Vendor" once left showForm=true forever, so
           * every subsequent row click reopened the create form instead of the
           * item's sourcing detail — the bug this screen kept exhibiting.
           */
          key={editing.itemId || "new"}
          itemId={editing.itemId}
          itemLabel={itemName(editing.itemId)}
          openForm={editing.openForm}
          items={items}
          vendors={vendors}
          // ALL mappings, not this item's. The drawer lets you change the
          // item, and pre-filtering here meant the "Selection today" panel kept
          // describing the item the drawer was opened with — so it stated the
          // wrong sourcing with complete confidence.
          mappings={mappings}
          toCandidate={toCandidate}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            fetchAll()
          }}
        />
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Item Sourcing",
  icon: Tag,
})

const VendorItemsPageGated = () => (
  <ModuleGate resource="vendor_item" label="Item Sourcing">
    <VendorItemsPage />
  </ModuleGate>
)

export default VendorItemsPageGated
