import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  DataTable,
  FocusModal,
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
import { ArrowPath, PlusMini, Swatch } from "@medusajs/icons"
import { useEffect, useMemo, useState } from "react"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { unwrapRow } from "../../lib/unwrap-row"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { useDistributionLookups } from "../../hooks/use-distribution-lookups"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * Reorder rules — replenishment policy per item per location (F4.1 §3.9, FR-24).
 *
 * Two fields here are routinely misread, so the form says what they mean rather
 * than assuming:
 *
 * - **Safety stock is a QUANTITY held back**, not a number of days. It is
 *   withheld from cover, so an item with a buffer reaches its trigger earlier.
 * - **Reorder point OVERRIDES the cover calculation entirely.** Setting it means
 *   consumption rate and lead time stop deciding anything — which is exactly
 *   what you want on day one, before any history exists.
 */

interface ReorderRule {
  id: string
  inventory_item_id: string
  location_id: string
  min_quantity: number
  max_quantity: number
  safety_stock: number
  reorder_point: number | null
  preferred_vendor_id: string | null
  review_period_days: number
  consumption_window_days: number
  is_active: boolean
}

interface RulesResponse {
  reorder_rules: ReorderRule[]
  count: number
}

const columnHelper = createDataTableColumnHelper<
  ReorderRule & { item: string; location: string }
>()

const filterDefinitions: FilterDefinition[] = [
  { field: "item", label: "Item", type: "text", placeholder: "Filter by item..." },
  {
    field: "is_active",
    label: "Active",
    type: "select",
    options: [
      { label: "Active", value: "true" },
      { label: "Inactive", value: "false" },
    ],
  },
]

const ReorderRulesPage = () => {
  const { warehouses, stores, items, locationName, itemName, loading: lookupsLoading } =
    useDistributionLookups()

  const [rules, setRules] = useState<ReorderRule[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<ReorderRule | "new" | null>(null)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })

  const fetchRules = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        limit: String(pagination.pageSize),
        offset: String(pagination.pageIndex * pagination.pageSize),
      })
      const response = await fetch(`/admin/reorder-rules?${params}`, {
        credentials: "include",
      })
      if (!response.ok) {
        throw new Error("Could not load reorder rules")
      }
      const data: RulesResponse = await response.json()
      setRules(data.reorder_rules)
      setCount(data.count)
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load reorder rules"
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchRules()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.pageIndex, pagination.pageSize])

  const columns = useMemo(
    () => [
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
      // "Maximum", not "Order up to" (spec §4.3, H-5). F4.1's engine treated
      // this as the target; F5.1 COMPUTES the target from demand and lead time
      // and uses this only as a ceiling. Leaving the old label would describe
      // the opposite of what the field now does.
      columnHelper.accessor("max_quantity", {
        header: "Maximum",
        enableSorting: true,
        sortLabel: "Maximum",
        cell: ({ getValue }) => <Text className="tabular-nums">{getValue()}</Text>,
      }),
      columnHelper.accessor("safety_stock", {
        header: "Safety stock",
        enableSorting: true,
        sortLabel: "Safety stock",
        cell: ({ getValue }) => <Text className="tabular-nums">{getValue()}</Text>,
      }),
      columnHelper.accessor("reorder_point", {
        header: "Reorder point",
        enableSorting: true,
        sortLabel: "Reorder point",
        cell: ({ getValue }) =>
          getValue() == null ? (
            // Absent means the cover calculation decides — worth saying, since
            // a blank cell otherwise reads as unconfigured.
            <Text className="text-ui-fg-muted">by cover</Text>
          ) : (
            <Text className="tabular-nums">{getValue()}</Text>
          ),
      }),
      columnHelper.accessor("consumption_window_days", {
        header: "Averaging",
        cell: ({ getValue }) => (
          <Text className="tabular-nums">{getValue()}d</Text>
        ),
      }),
      columnHelper.accessor("is_active", {
        header: "Active",
        enableSorting: true,
        sortLabel: "Active",
        cell: ({ getValue }) => (
          <Badge color={getValue() ? "green" : "grey"}>
            {getValue() ? "active" : "inactive"}
          </Badge>
        ),
      }),
    ],
    []
  )

  const rows = useMemo(
    () =>
      rules.map((rule) => ({
        ...rule,
        item: itemName(rule.inventory_item_id),
        location: locationName(rule.location_id),
      })),
    [rules, itemName, locationName]
  )

  const processed = useMemo(
    () =>
      applyTableFilters(rows, {
        search,
        searchFields: ["item", "location"],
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
    /*
     * `row.original`, not `row`: the DataTable passes TanStack's Row wrapper
     * despite typing it as the data. Storing the wrapper put an object with no
     * `min_quantity`/`is_active` into state, so the detail view rendered its
     * labels with every value blank and the status stuck at "Inactive".
     */
    onRowClick: (_event, row) => setEditing(unwrapRow(row)),
  })

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Replenishment Rules</Heading>
          <Text className="text-ui-fg-subtle">
            What to keep in stock, and when to reorder it
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchRules}>
            <ArrowPath />
          </IconButton>
          <PermissionGate resource="reorder_rule" action="create">
            <Button variant="primary" onClick={() => setEditing("new")}>
              <PlusMini />
              New Rule
            </Button>
          </PermissionGate>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-3 px-6 py-8">
          <Text className="text-ui-fg-error">{error}</Text>
          <Button variant="secondary" onClick={fetchRules}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="item"
            searchPlaceholder="Search rules..."
            savedViewsKey="reorder-rules-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}

      {editing && (
        <RuleDrawer
          /*
           * Keyed so a different rule gets a NEW component instance.
           *
           * Every field below is `useState(rule?.x)`, and an initialiser only
           * runs on mount. Without a key React reuses one instance for every
           * row, so the second rule you open still shows the first one's state
           * — or, if the modal was first opened via "New Rule", shows blanks
           * with an empty title. The key makes identity follow the rule.
           */
          key={editing === "new" ? "new" : editing.id}
          rule={editing === "new" ? null : editing}
          locations={[...warehouses, ...stores]}
          items={items}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            fetchRules()
          }}
        />
      )}
    </Container>
  )
}

/**
 * Create or edit one rule.
 *
 * A drawer rather than a page: a rule is eight numbers, and a full route for it
 * would put a navigation between the buyer and a change they make often.
 */
const RuleDrawer = ({
  rule,
  locations,
  items,
  onClose,
  onSaved,
}: {
  rule: ReorderRule | null
  locations: { stock_location_id: string; name?: string }[]
  items: { id: string; sku: string | null; title: string | null }[]
  onClose: () => void
  onSaved: () => void
}) => {
  // Details-first: show a read-only view when viewing, edit mode when creating or clicked.
  const isNew = rule === null
  const [isEditing, setIsEditing] = useState(isNew)

  const [itemId, setItemId] = useState(rule?.inventory_item_id ?? "")
  const [locationId, setLocationId] = useState(rule?.location_id ?? "")
  const [minQuantity, setMinQuantity] = useState(String(rule?.min_quantity ?? 0))
  const [maxQuantity, setMaxQuantity] = useState(String(rule?.max_quantity ?? ""))
  const [safetyStock, setSafetyStock] = useState(String(rule?.safety_stock ?? 0))
  const [reorderPoint, setReorderPoint] = useState(
    rule?.reorder_point == null ? "" : String(rule.reorder_point)
  )
  const [windowDays, setWindowDays] = useState(
    String(rule?.consumption_window_days ?? 30)
  )
  const [isActive, setIsActive] = useState(rule?.is_active ?? true)
  const [saving, setSaving] = useState(false)

  const handleSave = async (): Promise<void> => {
    if (!itemId || !locationId) {
      toast.error("Pick an item and a location")
      return
    }
    if (!Number(maxQuantity)) {
      toast.error("Order-up-to level is required")
      return
    }
    if (Number(minQuantity) > Number(maxQuantity)) {
      toast.error("Minimum cannot exceed the order-up-to level")
      return
    }

    setSaving(true)
    try {
      // POST upserts on (item, location) — a buyer adjusting a level should not
      // have to know whether a rule already exists.
      const response = await fetch("/admin/reorder-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          inventory_item_id: itemId,
          location_id: locationId,
          min_quantity: Number(minQuantity),
          max_quantity: Number(maxQuantity),
          safety_stock: Number(safetyStock),
          reorder_point: reorderPoint === "" ? null : Number(reorderPoint),
          consumption_window_days: Number(windowDays),
          is_active: isActive,
        }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "Could not save the rule")
        return
      }

      toast.success("Rule saved")
      onSaved()
    } catch {
      toast.error("Could not save the rule")
    } finally {
      setSaving(false)
    }
  }

  const itemLabel = useMemo(
    () => items.find((i) => i.id === itemId)?.title ?? items.find((i) => i.id === itemId)?.sku ?? itemId,
    [itemId, items]
  )
  const locationLabel = useMemo(
    () => locations.find((l) => l.stock_location_id === locationId)?.name ?? locationId,
    [locationId, locations]
  )

  return (
    <FocusModal open onOpenChange={(open) => !open && onClose()}>
      {/* Sized rather than full-bleed: FocusModal fills the viewport by
          default, which for a form this size is mostly empty space. */}
      <FocusModal.Content
          /*
           * FocusModal.Content defaults to `fixed inset-2` — a full-viewport
           * sheet. `inset-auto` releases that so the box can size to content;
           * without it the max-w below has nothing to act on.
           */
          className="inset-auto left-1/2 top-1/2 h-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2"
        >
        <FocusModal.Header className="justify-start px-6 py-4">
          {/* Wrapped in a column: the header is a flex row, so a bare title and
              subtitle sit side by side rather than stacking. */}
          <div className="flex flex-col gap-y-1">
            <FocusModal.Title asChild>
              <Heading level="h2">
                {isEditing
                  ? isNew
                    ? "New replenishment rule"
                    : `Edit rule — ${itemLabel}`
                  : `Rule — ${itemLabel}`}
              </Heading>
            </FocusModal.Title>
            {!isEditing && (
              <Text size="small" className="text-ui-fg-subtle">
                Current settings for this item at this location
              </Text>
            )}
          </div>
        </FocusModal.Header>

        <FocusModal.Body className="px-6 py-4 flex flex-col gap-4 overflow-y-auto">
          {/* Details view — shown when viewing an existing rule */}
          {!isEditing && rule && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-x-6 gap-y-5 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-5">
                <div className="flex flex-col gap-y-1">
                  <Text size="small" className="text-ui-fg-subtle">
                    Item
                  </Text>
                  <Text weight="plus">{itemLabel}</Text>
                </div>
                <div className="flex flex-col gap-y-1">
                  <Text size="small" className="text-ui-fg-subtle">
                    Location
                  </Text>
                  <Text weight="plus">{locationLabel}</Text>
                </div>
                <div className="flex flex-col gap-y-1">
                  <Text size="small" className="text-ui-fg-subtle">
                    Minimum stock
                  </Text>
                  <Text className="font-mono">{rule.min_quantity}</Text>
                </div>
                <div className="flex flex-col gap-y-1">
                  <Text size="small" className="text-ui-fg-subtle">
                    Order up to
                  </Text>
                  <Text className="font-mono">{rule.max_quantity}</Text>
                </div>
                <div className="flex flex-col gap-y-1">
                  <Text size="small" className="text-ui-fg-subtle">
                    Safety stock
                  </Text>
                  <Text className="font-mono">{rule.safety_stock}</Text>
                </div>
                <div className="flex flex-col gap-y-1">
                  <Text size="small" className="text-ui-fg-subtle">
                    Reorder point
                  </Text>
                  <Text className="font-mono">
                    {rule.reorder_point == null ? "by cover" : rule.reorder_point}
                  </Text>
                </div>
                <div className="flex flex-col gap-y-1">
                  <Text size="small" className="text-ui-fg-subtle">
                    Averaging window
                  </Text>
                  <Text className="font-mono">{rule.consumption_window_days}d</Text>
                </div>
                <div className="flex flex-col gap-y-1">
                  <Text size="small" className="text-ui-fg-subtle">
                    Status
                  </Text>
                  <Badge color={rule.is_active ? "green" : "grey"}>
                    {rule.is_active ? "Active" : "Inactive"}
                  </Badge>
                </div>
              </div>
            </div>
          )}

          {/* Edit form — shown when creating or after clicking Edit */}
          {isEditing && (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="rule-item">Item</Label>
                <select
                  id="rule-item"
                  disabled={Boolean(rule)}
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
            <Label htmlFor="rule-location">Location</Label>
            <select
              id="rule-location"
              disabled={Boolean(rule)}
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
                  {location.name}
                </option>
              ))}
            </select>
            <Text size="small" className="text-ui-fg-subtle">
              Rules on stores are stored but not yet evaluated — a store short of
              stock raises an indent, not a purchase order.
            </Text>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-min">Minimum</Label>
              <Input
                id="rule-min"
                type="number"
                min={0}
                value={minQuantity}
                onChange={(event) => setMinQuantity(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-max">Maximum</Label>
              <Input
                id="rule-max"
                type="number"
                min={1}
                value={maxQuantity}
                onChange={(event) => setMaxQuantity(event.target.value)}
              />
              <Text size="small" className="text-ui-fg-subtle">
                A ceiling, not a target. The engine works out how much to order
                from demand and lead time; this only caps it. Set below the
                reorder point and the item triggers on every run and can never
                be filled — which the run reports rather than absorbs.
              </Text>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-safety">Safety stock</Label>
            <Input
              id="rule-safety"
              type="number"
              min={0}
              value={safetyStock}
              onChange={(event) => setSafetyStock(event.target.value)}
            />
            <Text size="small" className="text-ui-fg-subtle">
              A quantity held back, not a number of days. It is withheld from
              cover, so the item reaches its trigger earlier.
            </Text>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-point">Reorder point (optional)</Label>
            <Input
              id="rule-point"
              type="number"
              min={0}
              placeholder="Leave blank to decide by days of cover"
              value={reorderPoint}
              onChange={(event) => setReorderPoint(event.target.value)}
            />
            <Text size="small" className="text-ui-fg-subtle">
              When set, this <strong>overrides</strong> the cover calculation
              entirely — consumption rate and lead time stop deciding. Useful on
              day one, before any history exists.
            </Text>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-window">Averaging window (days)</Label>
            <Input
              id="rule-window"
              type="number"
              min={1}
              value={windowDays}
              onChange={(event) => setWindowDays(event.target.value)}
            />
            <Text size="small" className="text-ui-fg-subtle">
              How far back consumption is averaged. A short window reacts fast
              and swings wildly; a long one is stable and slow.
            </Text>
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="rule-active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
            <Label htmlFor="rule-active" className="cursor-pointer">
              Active
            </Label>
          </div>
            </>
          )}
        </FocusModal.Body>

        <FocusModal.Footer>
          {!isEditing ? (
            <>
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
              <PermissionGate resource="reorder_rule" action="update">
                <Button variant="primary" onClick={() => setIsEditing(true)}>
                  Edit
                </Button>
              </PermissionGate>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setIsEditing(false)}>
                Cancel
              </Button>
              <Button variant="primary" isLoading={saving} onClick={handleSave}>
                Save
              </Button>
            </>
          )}
        </FocusModal.Footer>
      </FocusModal.Content>
    </FocusModal>
  )
}

export const config = defineRouteConfig({
  label: "Replenishment Rules",
  icon: Swatch,
})

const ReorderRulesPageGated = () => (
  <ModuleGate resource="reorder_rule" label="Replenishment Rules">
    <ReorderRulesPage />
  </ModuleGate>
)

export default ReorderRulesPageGated
