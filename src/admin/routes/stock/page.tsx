import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  DataTable,
  Drawer,
  Heading,
  IconButton,
  Input,
  Label,
  Text,
  Textarea,
  Toaster,
  createDataTableColumnHelper,
  toast,
  useDataTable,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import { ArrowPath, CircleStack, PlusMini } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"

import { applyTableFilters } from "../../lib/apply-table-filters"
import {
  buildPosting,
  validatePosting,
  type AdjustMode,
} from "../../lib/stock-adjustment"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { Quantity } from "../../components/quantity"
import { usePackagingLadders } from "../../hooks/use-packaging-ladders"
import { SecureField } from "../../components/secure-field"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * Stock on hand, and the only way to change it by hand (FR-10, FR-21).
 *
 * **Why this screen had to exist.** Every other balance change in the system is
 * the consequence of a document — a receipt against a purchase order, an issue
 * against an indent — and that is deliberate: stock that moved with no paper
 * behind it is stock nobody can explain. But two real events have no document.
 * A physical count disagrees with the system, and goods spoil. Without somewhere
 * to record those, the balance drifts from reality and every downstream
 * consumption rate is computed from a number that is wrong.
 *
 * There is a second, blunter reason. A newly registered item is stocked nowhere,
 * so the first attempt to dispatch it fails — correctly — and the only route out
 * was a full purchase-order-and-receipt cycle. That made a new item unusable
 * until someone did paperwork for stock that was already on the shelf.
 *
 * **A correction and a write-off are separate choices here** because they are
 * separate movement types in the ledger, and collapsing them would lose the
 * distinction that makes wastage reportable. A count correction says the system
 * was wrong; a write-off says the goods are gone. Both demand a reason — a
 * number with no explanation is indistinguishable from a typo once the person
 * who typed it has moved on.
 */

interface StockLevelRow {
  id: string
  inventory_item_id: string
  location_id: string
  stocked_quantity: number
  reserved_quantity: number
  available_quantity: number
  location_type: string | null
  /** Joined client-side for display and filtering. */
  sku: string
  /** What the item is CALLED — the primary label in the Item column. */
  item_title: string
  /**
   * What the place is CALLED. The label, because a code is something you learn
   * and a name is something you read.
   */
  location_name: string
  /** The distribution code, where one exists — blank for unprofiled locations. */
  location_code: string
}

interface InventoryItem {
  id: string
  sku: string | null
  title: string | null
}

interface LocationRow {
  stock_location_id: string
  code: string
  location_type: "warehouse" | "store"
  is_active: boolean
}

const columnHelper = createDataTableColumnHelper<StockLevelRow>()

const filterDefinitions: FilterDefinition[] = [
  // Two filters, not one: people arrive here either knowing what the thing is
  // called or holding a code off a document, and the previous single "Item"
  // filter silently only matched the code.
  {
    field: "item_title",
    label: "Item",
    type: "text",
    placeholder: "Filter by name…",
  },
  { field: "sku", label: "SKU", type: "text", placeholder: "Filter by SKU…" },
  {
    field: "location_type",
    label: "Location type",
    type: "select",
    options: [
      { label: "Warehouse", value: "warehouse" },
      { label: "Store", value: "store" },
    ],
  },
]

const StockPage = () => {
  const [levels, setLevels] = useState<StockLevelRow[]>([])
  const [items, setItems] = useState<InventoryItem[]>([])
  const [locations, setLocations] = useState<LocationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState(false)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 25,
  })

  const fetchAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [levelRes, itemRes, locationRes, stockLocationRes] =
        await Promise.all([
          fetch("/admin/stock-levels?limit=1000", { credentials: "include" }),
          fetch("/admin/inventory-items?limit=1000", { credentials: "include" }),
          fetch("/admin/locations?limit=200", { credentials: "include" }),
          // `/admin/locations` returns only locations POM has a profile for.
          // Stock can sit anywhere Medusa knows about, so the names come from
          // Medusa's own list — otherwise an unprofiled location renders as a
          // raw ULID, which tells the reader nothing about where the stock is.
          fetch("/admin/stock-locations?limit=500", { credentials: "include" }),
        ])

      if (!levelRes.ok) {
        throw new Error("Could not load stock levels")
      }

      const levelData = await levelRes.json()
      const itemData = itemRes.ok ? await itemRes.json() : { inventory_items: [] }
      const locationData = locationRes.ok
        ? await locationRes.json()
        : { locations: [] }

      const stockLocationData = stockLocationRes.ok
        ? await stockLocationRes.json()
        : { stock_locations: [] }

      const itemRows = (itemData.inventory_items ?? []) as InventoryItem[]
      const locationRows = (locationData.locations ?? []) as LocationRow[]
      const stockLocationRows = (stockLocationData.stock_locations ??
        []) as { id: string; name: string }[]

      // Name and code are carried separately rather than collapsed into one
      // string. A SKU is something you learn; a title is something you read,
      // and the column headed "Item" should answer that question first.
      const skuById = new Map(
        itemRows.map((i) => [i.id, i.sku ?? i.title ?? i.id])
      )
      const titleById = new Map(
        itemRows.map((i) => [i.id, i.title ?? i.sku ?? i.id])
      )
      const codeById = new Map(
        locationRows.map((l) => [l.stock_location_id, l.code])
      )
      const nameById = new Map(stockLocationRows.map((l) => [l.id, l.name]))

      setItems(itemRows)
      setLocations(locationRows.filter((l) => l.is_active))
      setLevels(
        ((levelData.stock_levels ?? []) as StockLevelRow[]).map((level) => ({
          ...level,
          stocked_quantity: Number(level.stocked_quantity ?? 0),
          reserved_quantity: Number(level.reserved_quantity ?? 0),
          available_quantity: Number(level.available_quantity ?? 0),
          sku: skuById.get(level.inventory_item_id) ?? level.inventory_item_id,
          item_title:
            titleById.get(level.inventory_item_id) ?? level.inventory_item_id,
          // Name, then code, then the id as a last resort. The id is never a
          // useful answer to "where is this?", but showing nothing at all
          // would be worse — a blank cell reads as a bug rather than as
          // missing configuration.
          location_name:
            nameById.get(level.location_id) ??
            codeById.get(level.location_id) ??
            level.location_id,
          location_code: codeById.get(level.location_id) ?? "",
        }))
      )
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load stock levels"
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchAll()
  }, [fetchAll])

  // One request for every item on screen, not one per row.
  const ladders = usePackagingLadders(
    useMemo(() => levels.map((level) => level.inventory_item_id), [levels])
  )

  const columns = useMemo(
    () => [
      // Name first, code beneath. The column is headed "Item", and the answer to
      // "which item?" is its name — the SKU is what you cross-reference with,
      // not what you scan for.
      columnHelper.accessor("item_title", {
        header: "Item",
        enableSorting: true,
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span>{row.original.item_title}</span>
            {row.original.sku !== row.original.item_title && (
              <span className="text-ui-fg-muted txt-compact-xsmall">
                {row.original.sku}
              </span>
            )}
          </div>
        ),
      }),
      columnHelper.accessor("location_name", {
        header: "Location",
        enableSorting: true,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span>{row.original.location_name}</span>
            {/* The code is kept, quietly: it is what indents and GRNs are
                written against, so someone cross-referencing a document needs
                it — but it should not be the first thing read. */}
            {row.original.location_code && (
              <span className="text-ui-fg-muted txt-compact-xsmall">
                {row.original.location_code}
              </span>
            )}
            {row.original.location_type && (
              <Badge size="2xsmall">
                {row.original.location_type === "warehouse" ? "WH" : "Store"}
              </Badge>
            )}
          </div>
        ),
      }),
      columnHelper.accessor("stocked_quantity", {
        header: "On hand",
        enableSorting: true,
        cell: ({ row, getValue }) => {
          const value = Number(getValue())
          // Zero is worth showing differently: it is the state that makes a
          // dispatch fail, and it reads as ordinary data otherwise.
          return (
            <Quantity
              baseQuantity={value}
              rungs={ladders[row.original.inventory_item_id]}
              stacked
              className={value === 0 ? "text-ui-fg-muted" : undefined}
            />
          )
        },
      }),
      columnHelper.accessor("reserved_quantity", {
        header: "Reserved",
        // Signed, because it is subtracted. Three related numbers sitting in a
        // row with no operator between them leaves the reader to guess which
        // way they combine.
        cell: ({ row, getValue }) => {
          const value = Number(getValue())
          return value === 0 ? (
            <span className="text-ui-fg-muted">0</span>
          ) : (
            <Quantity
              baseQuantity={value}
              rungs={ladders[row.original.inventory_item_id]}
              stacked
              signed
            />
          )
        },
      }),
      columnHelper.accessor("available_quantity", {
        header: "Available",
        cell: ({ row, getValue }) => (
          <Quantity
            baseQuantity={Number(getValue())}
            rungs={ladders[row.original.inventory_item_id]}
            stacked
            className="font-medium"
          />
        ),
      }),
    ],
    [ladders]
  )

  const filtered = useMemo(
    () =>
      applyTableFilters(levels, {
        search,
        // Both ends of the question — "where is RICE?" and "what does the
        // central warehouse hold?" — and both ways of naming a place, since
        // someone reading a GRN has the code and not the name.
        searchFields: ["item_title", "sku", "location_name", "location_code"],
        filtering,
        sorting: sorting ?? null,
      }),
    [levels, search, filtering, sorting]
  )

  const table = useDataTable({
    columns,
    data: filtered,
    getRowId: (row) => row.id,
    // `data` holds the full result set, so the table paginates it
    // itself and derives the total from it.
    manualPagination: false,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  const emptyLocations = levels.filter((l) => l.stocked_quantity === 0).length

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Stock on Hand</Heading>
          <Text className="text-ui-fg-subtle">
            {emptyLocations > 0
              ? `${levels.length} item/location balances — ${emptyLocations} at zero and cannot be issued`
              : `${levels.length} item/location balances`}
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchAll}>
            <ArrowPath />
          </IconButton>
          <PermissionGate resource="stock_movement" action="adjust">
            <Button variant="primary" onClick={() => setAdjusting(true)}>
              <PlusMini />
              Adjust Stock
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
            searchField="sku"
            searchPlaceholder="Search item or location…"
            savedViewsKey="stock-levels-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}

      {adjusting && (
        <AdjustStockDrawer
          items={items}
          locations={locations}
          levels={levels}
          onClose={() => setAdjusting(false)}
          onSaved={() => {
            setAdjusting(false)
            void fetchAll()
          }}
        />
      )}
    </Container>
  )
}

/**
 * Post a correction or a write-off.
 *
 * **The "counted" mode is the one people actually need.** Someone walking the
 * shelves knows the number they counted, not the difference between it and a
 * system figure they cannot see. Making them compute that difference is how you
 * get sign errors — and a sign error here writes a wrong balance AND a wrong
 * ledger row, so it survives the correction that follows it.
 *
 * The delta is still what gets posted, because that is what the ledger records.
 * The mode only decides who does the subtraction.
 */
function AdjustStockDrawer({
  items,
  locations,
  levels,
  onClose,
  onSaved,
}: {
  items: InventoryItem[]
  locations: LocationRow[]
  levels: StockLevelRow[]
  onClose: () => void
  onSaved: () => void
}) {
  const [itemId, setItemId] = useState("")
  const [locationId, setLocationId] = useState("")
  const [mode, setMode] = useState<AdjustMode>("count")
  const [quantity, setQuantity] = useState("")
  const [reason, setReason] = useState("")
  const [unitCost, setUnitCost] = useState("")
  const [saving, setSaving] = useState(false)

  /** Undefined when no level exists — which is different from a balance of 0. */
  const onHand = useMemo(() => {
    if (!itemId || !locationId) {
      return undefined
    }
    return levels.find(
      (l) => l.inventory_item_id === itemId && l.location_id === locationId
    )?.stocked_quantity
  }, [levels, itemId, locationId])

  /** Null until something is typed; the arithmetic itself lives in the lib. */
  const posting = useMemo(() => {
    if (!quantity || Number.isNaN(Number(quantity))) {
      return null
    }
    return buildPosting({ mode, quantity: Number(quantity), onHand })
  }, [quantity, mode, onHand])

  const handleSave = async (): Promise<void> => {
    if (!itemId || !locationId) {
      toast.error("Pick an item and a location")
      return
    }

    const input = { mode, quantity: Number(quantity), onHand }
    const problem = validatePosting(input, reason)
    if (problem) {
      toast.error(problem)
      return
    }

    const { delta, payloadQuantity, movement_type } = buildPosting(input)

    setSaving(true)
    try {
      const response = await fetch("/admin/stock-adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          inventory_item_id: itemId,
          location_id: locationId,
          quantity: payloadQuantity,
          movement_type,
          reason: reason.trim(),
          unit_cost: unitCost ? Number(unitCost) : undefined,
        }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "Could not post the adjustment")
        return
      }

      toast.success(
        delta > 0 ? `Added ${delta}` : `Removed ${Math.abs(delta)}`
      )
      onSaved()
    } catch {
      toast.error("Could not post the adjustment")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Adjust Stock</Drawer.Title>
        </Drawer.Header>

        <Drawer.Body className="flex flex-col gap-6 overflow-y-auto">
          <div className="flex flex-col gap-2">
            <Label htmlFor="adj-item">Item</Label>
            <select
              id="adj-item"
              className="bg-ui-bg-field border-ui-border-base txt-compact-small rounded-md border px-3 py-2"
              value={itemId}
              onChange={(event) => setItemId(event.target.value)}
            >
              <option value="">Select an item</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.sku ?? item.title ?? item.id}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="adj-location">Location</Label>
            <select
              id="adj-location"
              className="bg-ui-bg-field border-ui-border-base txt-compact-small rounded-md border px-3 py-2"
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
            >
              <option value="">Select a location</option>
              {locations.map((location) => (
                <option
                  key={location.stock_location_id}
                  value={location.stock_location_id}
                >
                  {location.code} — {location.location_type}
                </option>
              ))}
            </select>
          </div>

          {itemId && locationId && (
            <div className="bg-ui-bg-subtle rounded-lg px-4 py-3">
              <Text size="small">
                {onHand === undefined ? (
                  <>
                    This item is <strong>not stocked</strong> at this location
                    yet. A positive adjustment will start it off; a negative one
                    will be refused.
                  </>
                ) : (
                  <>
                    Currently on hand: <strong>{onHand}</strong>
                  </>
                )}
              </Text>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <Label>What happened</Label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["count", "I counted the stock"],
                  ["delta", "Add or remove a quantity"],
                  ["wastage", "Write off damaged or expired goods"],
                ] as [AdjustMode, string][]
              ).map(([value, label]) => (
                <Button
                  key={value}
                  size="small"
                  variant={mode === value ? "primary" : "secondary"}
                  onClick={() => setMode(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="adj-qty">
              {mode === "count"
                ? "Counted quantity"
                : mode === "wastage"
                  ? "Quantity written off"
                  : "Change (negative to remove)"}
            </Label>
            <Input
              id="adj-qty"
              type="number"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
            {posting && (
              <Text size="small" className="text-ui-fg-subtle">
                {posting.delta === 0
                  ? "No change — nothing will be posted."
                  : `Posts ${posting.delta > 0 ? "+" : ""}${posting.delta}${
                      onHand !== undefined
                        ? `, taking the balance to ${onHand + posting.delta}`
                        : ""
                    }.`}
              </Text>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="adj-reason">Reason</Label>
            <Textarea
              id="adj-reason"
              rows={3}
              placeholder={
                mode === "wastage"
                  ? "e.g. Expired on shelf, disposed 11 Aug"
                  : "e.g. Quarterly count, two cases found behind the pallet"
              }
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <Text size="small" className="text-ui-fg-subtle">
              Required, and permanent — the ledger is append-only, so this is
              the only explanation anyone will ever have for the number.
            </Text>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="adj-cost">Unit cost (optional)</Label>
            {/* Confidential (SC-2): absent, not blank, without the grant. */}
            <SecureField
              module="stock_movement"
              field="unit_cost"
              value={unitCost}
              render={(_value, { canEdit }) => (
                <Input
                  id="adj-cost"
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={unitCost}
                  onChange={(event) => setUnitCost(event.target.value)}
                />
              )}
            />
            <Text size="small" className="text-ui-fg-subtle">
              Worth setting on a write-off — it is what makes wastage reportable
              in money rather than units.
            </Text>
          </div>
        </Drawer.Body>

        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" isLoading={saving} onClick={handleSave}>
            Post Adjustment
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

export const config = defineRouteConfig({
  label: "Stock on Hand",
  icon: CircleStack,
})

const StockPageGated = () => (
  <ModuleGate resource="stock_movement" label="Stock on Hand">
    <StockPage />
  </ModuleGate>
)

export default StockPageGated
