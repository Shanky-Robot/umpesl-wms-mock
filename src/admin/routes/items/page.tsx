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
  Switch,
  Text,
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
import { ArchiveBox, ArrowPath, PlusMini } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { unwrapRow } from "../../lib/unwrap-row"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { Quantity } from "../../components/quantity"
import { usePackagingLadders } from "../../hooks/use-packaging-ladders"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * Items — the single surface for everything Cortex knows about a thing it
 * stocks (F5.1 J3, S-05…S-07; consolidated in F7.0).
 *
 * **Why this exists rather than un-hiding Medusa's product screens.** A Cortex
 * item is a Medusa `inventory_item` plus a POM `item_profile`, a packaging
 * ladder and its tier rates. Medusa's own product wizard asks for sales
 * channels, price lists and variants that mean nothing here, and exposing it
 * would create two answers to "where do I edit an item" — permanently.
 *
 * **One row per inventory item, which means one row per variant.** A 52g pack
 * and a 200g pack are separately stocked, separately sourced and separately
 * packed — a case holds a different number of each — so they are separate rows
 * rather than one hiding two realities.
 *
 * Registration is one item at a time. At the ~300-item catalogue this is sized
 * for, that is adequate; a paste-a-CSV drawer calling the same two endpoints is
 * a purely additive change if the catalogue grows.
 */

interface InventoryItem {
  id: string
  sku: string | null
  title: string | null
}

interface ItemProfile {
  id: string
  inventory_item_id: string
  is_perishable: boolean
  shelf_life_days: number | null
  min_residual_shelf_life_days: number | null
  storage_class: string
  service_level_percent: number | null
  abc_class: string | null
}

interface CatalogRow {
  id: string
  sku: string
  title: string
  configured: boolean
  storage_class: string
  perishable: boolean
  shelf_life: string
  abc_class: string
  service_level: string
}

const columnHelper = createDataTableColumnHelper<CatalogRow>()

const filterDefinitions: FilterDefinition[] = [
  { field: "title", label: "Item", type: "text", placeholder: "Filter by name…" },
  { field: "sku", label: "SKU", type: "text", placeholder: "Filter by SKU…" },
  {
    field: "configured",
    label: "Replenishment set up",
    type: "select",
    options: [
      { label: "Configured", value: "true" },
      { label: "Not configured", value: "false" },
    ],
  },
  {
    field: "abc_class",
    label: "ABC class",
    type: "select",
    options: [
      { label: "A", value: "A" },
      { label: "B", value: "B" },
      { label: "C", value: "C" },
    ],
  },
]

const ItemsPage = () => {
  const [items, setItems] = useState<InventoryItem[]>([])
  const [profiles, setProfiles] = useState<ItemProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<CatalogRow | "new" | null>(null)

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
      const [itemRes, profileRes] = await Promise.all([
        fetch("/admin/inventory-items?limit=1000", { credentials: "include" }),
        fetch("/admin/item-profiles?limit=1000", { credentials: "include" }),
      ])
      if (!itemRes.ok) {
        throw new Error("Could not load the catalogue")
      }

      const itemData = await itemRes.json()
      setItems(itemData.inventory_items ?? [])

      // A missing profile is a normal state, not an error — the row simply
      // shows as not configured.
      if (profileRes.ok) {
        const profileData = await profileRes.json()
        setProfiles(profileData.item_profiles ?? [])
      }
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load the catalogue"
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  const rows = useMemo<CatalogRow[]>(() => {
    const byItem = new Map(profiles.map((p) => [p.inventory_item_id, p]))

    return items.map((item) => {
      const profile = byItem.get(item.id)
      return {
        id: item.id,
        sku: item.sku ?? item.id,
        title: item.title ?? "",
        configured: Boolean(profile),
        storage_class: profile?.storage_class ?? "—",
        perishable: Boolean(profile?.is_perishable),
        shelf_life: profile?.shelf_life_days
          ? `${profile.shelf_life_days}d`
          : "—",
        // Null resolves to B, so the column shows what the engine will use
        // rather than a blank that reads as unset.
        abc_class: profile?.abc_class ?? (profile ? "B (default)" : "—"),
        service_level: profile?.service_level_percent
          ? `${profile.service_level_percent}%`
          : profile
            ? "class default"
            : "—",
      }
    })
  }, [items, profiles])

  // One request covering every row on screen.
  const ladders = usePackagingLadders(
    useMemo(() => rows.map((row) => row.id), [rows])
  )

  /**
   * On-hand totals per item, summed across locations.
   *
   * Fetched once for the whole catalogue rather than per row. An item with no
   * stock row anywhere is left absent rather than shown as zero — "we hold none"
   * and "this has never been stocked anywhere" are different facts, and only the
   * first should read as a zero.
   */
  const [stockByItem, setStockByItem] = useState<Record<string, number>>({})

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/admin/stock-levels?limit=1000", {
          credentials: "include",
        })
        if (!response.ok) {
          return
        }
        const body = await response.json()
        const totals: Record<string, number> = {}
        for (const level of body.stock_levels ?? []) {
          const id = level.inventory_item_id as string
          totals[id] = (totals[id] ?? 0) + Number(level.stocked_quantity ?? 0)
        }
        setStockByItem(totals)
      } catch {
        // Stock is supporting information here; the catalogue is still usable
        // without it, so a failure leaves the column blank rather than the page.
      }
    })()
  }, [])

  const columns = useMemo(
    () => [
      // Description leads. A catalogue is read by people looking for a thing
      // they can name; the SKU is what they carry back to a document
      // afterwards, so it sits beneath rather than in front.
      columnHelper.accessor("title", {
        header: "Item",
        enableSorting: true,
        sortLabel: "Item",
        cell: ({ row }) => (
          <div className="flex flex-col">
            {/* The name is the way in. Everything about an item now lives on one
                page, so the list's job is to get you there. */}
            <Link
              to={`/items/${row.original.id}`}
              className="hover:text-ui-fg-interactive"
            >
              {row.original.title}
            </Link>
            {row.original.sku && row.original.sku !== row.original.title && (
              <span className="text-ui-fg-muted txt-compact-xsmall">
                {row.original.sku}
              </span>
            )}
          </div>
        ),
      }),
      // What is actually on the shelf, summed across locations. The per-location
      // split lives on Stock on Hand; here the question is only "do we have any".
      columnHelper.display({
        id: "stock",
        header: "On hand",
        cell: ({ row }) => {
          const total = stockByItem[row.original.id]
          if (total === undefined) {
            return <Text size="small" className="text-ui-fg-muted">—</Text>
          }
          return (
            <Quantity
              baseQuantity={total}
              rungs={ladders[row.original.id]}
              stacked
              className={total === 0 ? "text-ui-fg-muted" : undefined}
            />
          )
        },
      }),
      // The ladder belongs where items are looked at. Without it, packaging is
      // configured on a screen nobody visits until they already know it exists.
      columnHelper.display({
        id: "packaging",
        header: "Packaging",
        cell: ({ row }) => {
          const rungs = ladders[row.original.id] ?? []
          if (rungs.length === 0) {
            return (
              // A link, not a label: "not configured" that cannot be acted on
              // just tells somebody off. This is the entry point to setting it.
              <Link
                to={`/items/${row.original.id}?tab=packaging`}
                className="text-ui-fg-interactive txt-compact-small"
              >
                Set up packaging
              </Link>
            )
          }
          // Ascending, so it reads as the chain it is: Packet → Case → Carton.
          const chain = [...rungs]
            .sort((a, b) => a.conversion_factor - b.conversion_factor)
            .map((rung, index) =>
              index === 0
                ? rung.unit_code
                : `${rung.unit_code} ×${rung.conversion_factor}`
            )
            .join(" → ")
          return (
            <Link
              to={`/items/${row.original.id}?tab=packaging`}
              className="txt-compact-small hover:text-ui-fg-interactive"
            >
              {chain}
            </Link>
          )
        },
      }),
      columnHelper.accessor("configured", {
        header: "Replenishment",
        enableSorting: true,
        sortLabel: "Replenishment",
        cell: ({ getValue }) =>
          getValue() ? (
            <Badge color="green">configured</Badge>
          ) : (
            // Not an error: the engine defaults such an item to class B. But it
            // means nobody has said whether it spoils, which matters.
            <Badge color="orange">not set up</Badge>
          ),
      }),
      columnHelper.accessor("storage_class", {
        header: "Storage",
        enableSorting: true,
        sortLabel: "Storage",
      }),
      columnHelper.accessor("shelf_life", {
        header: "Shelf life",
        cell: ({ row }) =>
          row.original.perishable ? (
            <Text className="text-ui-fg-error">{row.original.shelf_life}</Text>
          ) : (
            <Text className="text-ui-fg-muted">—</Text>
          ),
      }),
      columnHelper.accessor("abc_class", {
        header: "Class",
        enableSorting: true,
        sortLabel: "Class",
      }),
      columnHelper.accessor("service_level", {
        header: "Service level",
      }),
    ],
    [ladders, stockByItem]
  )

  const processed = useMemo(
    () =>
      applyTableFilters(rows, {
        search,
        searchFields: ["sku", "title"],
        filtering,
        sorting,
      }),
    [rows, search, filtering, sorting]
  )

  const table = useDataTable({
    data: processed,
    columns,
    getRowId: (row) => row.id,
    // `data` holds the full result set, so the table paginates it
    // itself and derives the total from it.
    manualPagination: false,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => setEditing(unwrapRow(row)),
  })

  const unconfigured = rows.filter((row) => !row.configured).length

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Items</Heading>
          <Text className="text-ui-fg-subtle">
            {unconfigured > 0
              ? `${rows.length} items · ${unconfigured} without replenishment attributes`
              : `${rows.length} items, all configured`}
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchAll}>
            <ArrowPath />
          </IconButton>
          <PermissionGate resource="item_profile" action="create">
            <Button variant="primary" onClick={() => setEditing("new")}>
              <PlusMini />
              Register Product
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
            searchPlaceholder="Search the catalogue…"
            savedViewsKey="catalog-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}

      {editing && (
        <ItemDrawer
          row={editing === "new" ? null : editing}
          profile={
            editing === "new"
              ? null
              : (profiles.find((p) => p.inventory_item_id === editing.id) ?? null)
          }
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

/**
 * Register a new item, or edit an existing one's replenishment attributes.
 *
 * Registration is two calls: create the `inventory_item`, then set its profile.
 * The profile endpoint upserts, so a retry after a partial failure is safe — and
 * an item created without a profile is a valid, editable state rather than
 * wreckage.
 */
/**
 * Which vendors can supply this item, and which one the engine would pick.
 *
 * Loads on its own rather than with the catalogue: the list is only ever seen
 * for one item at a time, and fetching every item's mappings up front to show
 * one row's worth would be work thrown away on every page load.
 */
const SuppliedByPanel = ({ itemId }: { itemId: string }) => {
  const [mappings, setMappings] = useState<
    {
      id: string
      vendor_id: string
      vendor_name: string
      unit_price: number | null
      lead_time_days: number | null
      is_preferred: boolean
      is_active: boolean
    }[]
  >([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    const load = async (): Promise<void> => {
      try {
        const [mappingRes, vendorRes] = await Promise.all([
          fetch(`/admin/vendor-items?inventory_item_id=${itemId}&limit=100`, {
            credentials: "include",
          }),
          fetch("/admin/vendors?limit=200", { credentials: "include" }),
        ])
        if (!mappingRes.ok || cancelled) {
          return
        }

        const mappingData = await mappingRes.json()
        const vendorData = vendorRes.ok
          ? await vendorRes.json()
          : { vendors: [] }

        const nameById = new Map(
          (vendorData.vendors as { id: string; name: string }[]).map(
            (vendor) => [vendor.id, vendor.name]
          )
        )

        if (!cancelled) {
          setMappings(
            (mappingData.vendor_items ?? []).map(
              (mapping: { vendor_id: string }) => ({
                ...mapping,
                vendor_name: nameById.get(mapping.vendor_id) ?? mapping.vendor_id,
              })
            )
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [itemId])

  if (loading) {
    return null
  }

  return (
    <div className="border-ui-border-base mt-2 rounded-lg border p-4">
      <Heading level="h3" className="mb-2">
        Supplied by
      </Heading>

      {mappings.length === 0 ? (
        <Text size="small" className="text-ui-fg-subtle">
          No vendor is mapped to this item, so the engine reports{" "}
          <strong>no_vendor</strong> and cannot order it however short it runs.
          Map one from Item Sourcing.
        </Text>
      ) : (
        <div className="flex flex-col gap-2">
          {mappings.map((mapping) => (
            <div
              key={mapping.id}
              className="flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <Text size="small">{mapping.vendor_name}</Text>
                {mapping.is_preferred && (
                  <Badge size="2xsmall" color="green">
                    Preferred
                  </Badge>
                )}
                {!mapping.is_active && (
                  <Badge size="2xsmall" color="orange">
                    Inactive
                  </Badge>
                )}
              </div>
              <Text size="small" className="text-ui-fg-subtle">
                {mapping.lead_time_days != null
                  ? `${mapping.lead_time_days} days`
                  : "vendor default"}
              </Text>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const ItemDrawer = ({
  row,
  profile,
  onClose,
  onSaved,
}: {
  row: CatalogRow | null
  profile: ItemProfile | null
  onClose: () => void
  onSaved: () => void
}) => {
  const isNew = row === null

  const [sku, setSku] = useState(row?.sku ?? "")
  const [title, setTitle] = useState(row?.title ?? "")
  const [isPerishable, setIsPerishable] = useState(profile?.is_perishable ?? false)
  const [shelfLife, setShelfLife] = useState(
    profile?.shelf_life_days ? String(profile.shelf_life_days) : ""
  )
  const [minResidual, setMinResidual] = useState(
    profile?.min_residual_shelf_life_days
      ? String(profile.min_residual_shelf_life_days)
      : ""
  )
  const [storageClass, setStorageClass] = useState(
    profile?.storage_class ?? "ambient"
  )
  const [abcClass, setAbcClass] = useState(profile?.abc_class ?? "")
  const [serviceLevel, setServiceLevel] = useState(
    profile?.service_level_percent ? String(profile.service_level_percent) : ""
  )
  const [saving, setSaving] = useState(false)

  const handleSave = async (): Promise<void> => {
    if (isNew && !sku.trim()) {
      toast.error("A SKU is required")
      return
    }
    if (isPerishable && !shelfLife) {
      // Without it the shelf-life cap cannot be applied, and the engine would
      // happily buy six weeks of something that lasts three days.
      toast.error("A perishable item needs a shelf life")
      return
    }

    setSaving(true)
    try {
      let itemId = row?.id

      if (isNew) {
        const itemRes = await fetch("/admin/inventory-items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ sku: sku.trim(), title: title.trim() || sku.trim() }),
        })
        const itemData = await itemRes.json().catch(() => null)
        if (!itemRes.ok) {
          toast.error(itemData?.message ?? "Could not create the item")
          return
        }
        itemId = itemData.inventory_item.id

        // Establish the item at every active location, at zero.
        //
        // Without this the item exists but is stocked nowhere, and the first
        // attempt to move it fails with "inventory level not found" — a raw
        // framework error that says nothing about what the user did wrong.
        // Creating the levels here makes the item receivable and visible in
        // stock views from the moment it is registered.
        try {
          const locationRes = await fetch("/admin/locations?limit=200", {
            credentials: "include",
          })
          if (locationRes.ok) {
            const locationData = await locationRes.json()
            const active = (locationData.locations ?? []).filter(
              (l: { is_active: boolean }) => l.is_active
            )
            await Promise.all(
              active.map((location: { stock_location_id: string }) =>
                fetch(`/admin/inventory-items/${itemId}/location-levels`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  credentials: "include",
                  body: JSON.stringify({
                    location_id: location.stock_location_id,
                    stocked_quantity: 0,
                  }),
                })
              )
            )
          }
        } catch {
          // Non-fatal: the item and its profile are the important records, and
          // a receipt will create any missing level on arrival.
          toast.info?.(
            "Item created — stock locations will be set up on first receipt"
          )
        }
      }

      const profileRes = await fetch("/admin/item-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          inventory_item_id: itemId,
          is_perishable: isPerishable,
          shelf_life_days: shelfLife ? Number(shelfLife) : null,
          min_residual_shelf_life_days: minResidual ? Number(minResidual) : null,
          storage_class: storageClass,
          abc_class: abcClass || null,
          // Whole percentage points, never a probability — an integer column
          // would truncate 0.95 to 0 and leave no safety stock at all.
          service_level_percent: serviceLevel ? Number(serviceLevel) : null,
        }),
      })

      const profileData = await profileRes.json().catch(() => null)
      if (!profileRes.ok) {
        toast.error(
          profileData?.error?.message ??
            (isNew
              ? "Item created, but its replenishment attributes did not save — edit it to retry"
              : "Could not save the attributes")
        )
        return
      }

      toast.success(isNew ? `${sku} registered` : "Attributes saved")
      onSaved()
    } catch {
      toast.error("Could not save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>
            {isNew ? "Register a product" : `${row?.sku} — replenishment`}
          </Drawer.Title>
        </Drawer.Header>

        <Drawer.Body className="flex flex-col gap-4 overflow-y-auto">
          {isNew && (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="cat-sku">SKU</Label>
                <Input
                  id="cat-sku"
                  value={sku}
                  onChange={(event) => setSku(event.target.value)}
                  placeholder="RICE-25KG"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="cat-title">Description</Label>
                <Input
                  id="cat-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Rice 25kg sack"
                />
              </div>
            </>
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="cat-storage">Storage class</Label>
            <select
              id="cat-storage"
              className="bg-ui-bg-field border-ui-border-base txt-compact-small rounded-md border px-3 py-2"
              value={storageClass}
              onChange={(event) => setStorageClass(event.target.value)}
            >
              <option value="ambient">Ambient</option>
              <option value="chilled">Chilled</option>
              <option value="frozen">Frozen</option>
              <option value="hazardous">Hazardous</option>
            </select>
            <Text size="small" className="text-ui-fg-subtle">
              Warehouse capacity caps are applied per storage class.
            </Text>
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="cat-perishable"
              checked={isPerishable}
              onCheckedChange={setIsPerishable}
            />
            <Label htmlFor="cat-perishable" className="cursor-pointer">
              Perishable
            </Label>
          </div>

          {isPerishable && (
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="cat-shelf">Shelf life (days)</Label>
                <Input
                  id="cat-shelf"
                  type="number"
                  min={1}
                  value={shelfLife}
                  onChange={(event) => setShelfLife(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="cat-residual">Min life on arrival</Label>
                <Input
                  id="cat-residual"
                  type="number"
                  min={0}
                  value={minResidual}
                  onChange={(event) => setMinResidual(event.target.value)}
                />
              </div>
              <Text size="small" className="text-ui-fg-subtle col-span-2">
                The engine caps an order at what can be sold before expiry. Where
                a vendor minimum exceeds that cap it raises an exception rather
                than choosing between them.
              </Text>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="cat-abc">ABC class</Label>
              <select
                id="cat-abc"
                className="bg-ui-bg-field border-ui-border-base txt-compact-small rounded-md border px-3 py-2"
                value={abcClass}
                onChange={(event) => setAbcClass(event.target.value)}
              >
                <option value="">B — balanced (default)</option>
                <option value="A">A — high value / velocity</option>
                <option value="B">B — balanced</option>
                <option value="C">C — long tail</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="cat-service">Service level (%)</Label>
              <Input
                id="cat-service"
                type="number"
                min={50}
                max={100}
                placeholder="class default"
                value={serviceLevel}
                onChange={(event) => setServiceLevel(event.target.value)}
              />
            </div>
            <Text size="small" className="text-ui-fg-subtle col-span-2">
              Class sets the default cover: A 98%, B 95%, C 90%. A higher service
              level buys more buffer — which on a perishable converts directly
              into waste.
            </Text>
          </div>

          {/* ── Supplied by ───────────────────────────────────────────────
              The mirror of the vendor's Items Supplied tab. Shown here
              because the attributes above only decide HOW MUCH to order —
              without a vendor mapping the item cannot be ordered at all, and
              that failure is otherwise invisible from this screen. */}
          {!isNew && row && <SuppliedByPanel itemId={row.id} />}
        </Drawer.Body>

        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" isLoading={saving} onClick={handleSave}>
            {isNew ? "Register" : "Save"}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

export const config = defineRouteConfig({
  label: "Items",
  icon: ArchiveBox,
})

const ItemsPageGated = () => (
  <ModuleGate resource="item_profile" label="Items">
    <ItemsPage />
  </ModuleGate>
)

export default ItemsPageGated
