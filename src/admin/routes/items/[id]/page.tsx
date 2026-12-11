import {
  Badge,
  Container,
  Heading,
  Text,
  Toaster,
} from "@medusajs/ui"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useParams, useSearchParams } from "react-router-dom"

import { ModuleGate } from "../../../components/permission-gate"
import { PackagingLadderEditor } from "../../../components/packaging-ladder-editor"
import { Quantity } from "../../../components/quantity"
import { usePackagingLadders } from "../../../hooks/use-packaging-ladders"

/**
 * One item, everything about it (F7.0 §2.2).
 *
 * Replaces three product-scoped sidebar entries with tabs on the thing they all
 * described. The list answers "which items need attention"; this answers
 * "everything about this one".
 *
 * **Tabs live in the URL** (`?tab=packaging`) rather than in component state.
 * A tab you cannot link to is a tab you cannot put in a runbook, an audit note
 * or a demo script — and a browser Back that skips five tabs at once is its own
 * kind of hostile.
 *
 * **Stock on Hand stays a top-level screen.** The Stock tab answers "where is
 * this item?"; the standalone screen answers "what is low across everything?",
 * which no item page can. Adjustments stay there too — a stock correction is an
 * act of stocktaking across a location, not a property of one item.
 */

const TABS = [
  { id: "overview", label: "Overview" },
  // One tab, not two. The ladder and its rates are the same editor — a rate
  // belongs to a rung, and splitting them meant pricing a tier you could not
  // see. `pricing` is still accepted as an alias so older links keep working.
  { id: "packaging", label: "Packaging & Pricing" },
  { id: "planning", label: "Planning" },
  { id: "sourcing", label: "Sourcing" },
  { id: "stock", label: "Stock" },
] as const

type TabId = (typeof TABS)[number]["id"]

interface InventoryItem {
  id: string
  sku: string | null
  title: string | null
  description: string | null
  requires_shipping: boolean
}

interface ItemProfile {
  inventory_item_id: string
  is_perishable: boolean
  shelf_life_days: number | null
  storage_class: string
  service_level_percent: number | null
  abc_class: string | null
}

interface StockLevel {
  location_id: string
  stocked_quantity: number
  reserved_quantity: number
  available_quantity: number
}

interface VendorItem {
  id: string
  vendor_id: string
  vendor_sku: string | null
  unit_price: number | string | null
  currency: string | null
  lead_time_days: number | null
  min_order_quantity: number | null
  order_multiple: number | null
  is_preferred: boolean
  is_active: boolean
}

interface ReorderRule {
  id: string
  location_id: string
  min_quantity: number | null
  max_quantity: number | null
  safety_stock: number | null
  reorder_point: number | null
  review_period_days: number | null
  autonomy_level: string | null
  is_active: boolean
}

interface LocationRef {
  stock_location_id: string
  code: string
  location_type: string
  stock_location: { id: string; name: string } | null
}

const ItemDetailPage = () => {
  const { id = "" } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()

  const raw = searchParams.get("tab")
  // `?tab=pricing` predates the merge; keep it resolving rather than silently
  // dropping anyone to Overview.
  const normalised = raw === "pricing" ? "packaging" : raw
  const tab: TabId = TABS.some((t) => t.id === normalised)
    ? (normalised as TabId)
    : "overview"

  const [item, setItem] = useState<InventoryItem | null>(null)
  const [profile, setProfile] = useState<ItemProfile | null>(null)
  const [levels, setLevels] = useState<StockLevel[]>([])
  const [sourcing, setSourcing] = useState<VendorItem[]>([])
  const [rules, setRules] = useState<ReorderRule[]>([])
  const [locations, setLocations] = useState<LocationRef[]>([])
  const [vendorNames, setVendorNames] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const ladders = usePackagingLadders(useMemo(() => [id], [id]))
  const rungs = ladders[id]

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    setError(null)
    try {
      const [itemRes, profileRes, stockRes, sourcingRes, rulesRes, locationRes, vendorRes] =
        await Promise.all([
          fetch(`/admin/inventory-items/${id}`, { credentials: "include" }),
          fetch(`/admin/item-profiles?inventory_item_id=${id}`, {
            credentials: "include",
          }),
          fetch(`/admin/stock-levels?limit=200`, { credentials: "include" }),
          fetch(`/admin/vendor-items?inventory_item_id=${id}&limit=100`, {
            credentials: "include",
          }),
          fetch(`/admin/reorder-rules?inventory_item_id=${id}&limit=100`, {
            credentials: "include",
          }),
          fetch(`/admin/locations?limit=200`, { credentials: "include" }),
          fetch(`/admin/vendors?limit=200`, { credentials: "include" }),
        ])

      if (!itemRes.ok) {
        throw new Error("Couldn't load this item")
      }
      const itemBody = await itemRes.json()
      setItem(itemBody.inventory_item ?? null)

      // Both are supporting information — an item with neither is still a valid
      // item, so their absence must not fail the page.
      if (profileRes.ok) {
        const body = await profileRes.json()
        setProfile(body.item_profiles?.[0] ?? null)
      }
      if (stockRes.ok) {
        const body = await stockRes.json()
        setLevels(
          (body.stock_levels ?? []).filter(
            (level: StockLevel & { inventory_item_id: string }) =>
              level.inventory_item_id === id
          )
        )
      }
      if (sourcingRes.ok) {
        const body = await sourcingRes.json()
        setSourcing(body.vendor_items ?? [])
      }
      if (rulesRes.ok) {
        const body = await rulesRes.json()
        setRules(body.reorder_rules ?? [])
      }
      if (locationRes.ok) {
        const body = await locationRes.json()
        setLocations(body.locations ?? [])
      }
      if (vendorRes.ok) {
        const body = await vendorRes.json()
        setVendorNames(
          Object.fromEntries(
            (body.vendors ?? []).map((v: { id: string; name: string }) => [
              v.id,
              v.name,
            ])
          )
        )
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't load")
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const onHand = levels.reduce(
    (total, level) => total + Number(level.stocked_quantity ?? 0),
    0
  )

  /** An id is never a useful answer to "where?" — resolve to the name. */
  const locationName = (locationId: string): string => {
    const match = locations.find(
      (location) => location.stock_location_id === locationId
    )
    return match?.stock_location?.name ?? match?.code ?? locationId
  }

  const setTab = (next: TabId) => {
    // `replace` so flicking through tabs does not bury the previous page under
    // six history entries.
    setSearchParams(next === "overview" ? {} : { tab: next }, { replace: true })
  }

  if (loading) {
    return (
      <Container className="p-6">
        <Text className="text-ui-fg-subtle">Loading item…</Text>
      </Container>
    )
  }

  if (error || !item) {
    return (
      <Container className="p-6">
        <Text className="text-ui-fg-error">{error ?? "Item not found"}</Text>
        <Link to="/items" className="text-ui-fg-interactive txt-compact-small">
          Back to Items
        </Link>
      </Container>
    )
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Link
          to="/items"
          className="text-ui-fg-subtle txt-compact-xsmall hover:text-ui-fg-base"
        >
          ← Items
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-3">
          <Heading level="h1">{item.title ?? item.sku ?? item.id}</Heading>
          {item.sku && (
            <Text size="small" className="text-ui-fg-muted">
              {item.sku}
            </Text>
          )}
          {rungs?.length ? (
            <Badge size="2xsmall" color="green">
              {rungs.length} {rungs.length === 1 ? "tier" : "tiers"}
            </Badge>
          ) : (
            <Badge size="2xsmall" color="orange">
              No packaging
            </Badge>
          )}
        </div>
      </div>

      <div className="flex gap-x-1 overflow-x-auto px-6">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setTab(entry.id)}
            aria-current={tab === entry.id ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-3 txt-compact-small transition-colors ${
              tab === entry.id
                ? "border-ui-fg-base text-ui-fg-base"
                : "border-transparent text-ui-fg-subtle hover:text-ui-fg-base"
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid gap-6 px-6 py-6 md:grid-cols-2">
          <Field label="SKU" value={item.sku ?? "—"} />
          <Field
            label="On hand"
            value={
              levels.length === 0 ? (
                <Text size="small" className="text-ui-fg-muted">
                  Not stocked anywhere
                </Text>
              ) : (
                <Quantity baseQuantity={onHand} rungs={rungs} />
              )
            }
          />
          <Field
            label="Packaging"
            value={
              rungs?.length ? (
                [...rungs]
                  .sort((a, b) => a.conversion_factor - b.conversion_factor)
                  .map((rung, index) =>
                    index === 0
                      ? rung.unit_code
                      : `${rung.unit_code} ×${rung.conversion_factor}`
                  )
                  .join(" → ")
              ) : (
                <button
                  type="button"
                  onClick={() => setTab("packaging")}
                  className="text-ui-fg-interactive txt-compact-small"
                >
                  Set up packaging
                </button>
              )
            }
          />
          <Field
            label="Replenishment"
            value={profile ? "Configured" : "Not set up"}
          />
          <Field label="Storage" value={profile?.storage_class ?? "—"} />
          <Field
            label="Shelf life"
            value={profile?.shelf_life_days ? `${profile.shelf_life_days} days` : "—"}
          />
          {item.description && (
            <div className="md:col-span-2">
              <Field label="Description" value={item.description} />
            </div>
          )}
        </div>
      )}

      {tab === "packaging" && (
        <div className="px-6 py-2">
          <PackagingLadderEditor inventoryItemId={id} />
        </div>
      )}

      {tab === "planning" && (
        <div className="px-6 py-6">
          {!profile && rules.length === 0 ? (
            <Empty
              title="No replenishment setup"
              detail="Without a profile the engine treats this as class B and assumes it does not spoil."
              to="/items"
              linkLabel="Set it up on the Items list"
            />
          ) : (
            <>
              <div className="grid gap-6 md:grid-cols-3">
                <Field
                  label="Perishable"
                  value={profile?.is_perishable ? "Yes" : "No"}
                />
                <Field
                  label="Shelf life"
                  value={
                    profile?.shelf_life_days
                      ? `${profile.shelf_life_days} days`
                      : "—"
                  }
                />
                <Field label="Storage" value={profile?.storage_class ?? "—"} />
                <Field
                  label="ABC class"
                  value={profile?.abc_class ?? "B (default)"}
                />
                <Field
                  label="Service level"
                  value={
                    profile?.service_level_percent
                      ? `${profile.service_level_percent}%`
                      : "Class default"
                  }
                />
              </div>

              <Heading level="h2" className="mb-2 mt-8">
                Reorder rules
              </Heading>
              {rules.length === 0 ? (
                <Text size="small" className="text-ui-fg-subtle">
                  None set. The engine falls back to computed levels.
                </Text>
              ) : (
                <table className="w-full text-left txt-compact-small">
                  <thead className="text-ui-fg-subtle">
                    <tr>
                      <th className="py-2">Location</th>
                      <th>Reorder point</th>
                      <th>Safety stock</th>
                      <th>Max</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rules.map((rule) => (
                      <tr key={rule.id} className="border-t border-ui-border-base">
                        <td className="py-2">{locationName(rule.location_id)}</td>
                        <td>
                          <Quantity
                            baseQuantity={Number(rule.reorder_point ?? 0)}
                            rungs={rungs}
                          />
                        </td>
                        <td>
                          <Quantity
                            baseQuantity={Number(rule.safety_stock ?? 0)}
                            rungs={rungs}
                          />
                        </td>
                        <td>
                          {rule.max_quantity == null ? (
                            "—"
                          ) : (
                            <Quantity
                              baseQuantity={Number(rule.max_quantity)}
                              rungs={rungs}
                            />
                          )}
                        </td>
                        <td>
                          {rule.review_period_days
                            ? `${rule.review_period_days}d`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      )}

      {tab === "sourcing" && (
        <div className="px-6 py-6">
          {sourcing.length === 0 ? (
            <Empty
              title="No vendor supplies this item"
              detail="The reorder engine will report it as unsourced and can do nothing about it."
              /*
               * Carries the item through. Linking to a bare "/vendor-items"
               * answered "add a vendor" with a list of every item and no
               * indication which one was meant — the user had to find the row
               * they had just been looking at.
               */
              to={`/vendor-items?map=${id}`}
              linkLabel="Add a vendor"
            />
          ) : (
            <table className="w-full text-left txt-compact-small">
              <thead className="text-ui-fg-subtle">
                <tr>
                  <th className="py-2">Vendor</th>
                  <th>Unit price</th>
                  <th>Lead time</th>
                  <th>Min order</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {sourcing.map((mapping) => (
                  <tr key={mapping.id} className="border-t border-ui-border-base">
                    <td className="py-2">
                      {vendorNames[mapping.vendor_id] ?? mapping.vendor_id}
                      {mapping.vendor_sku && (
                        <span className="ml-2 text-ui-fg-muted">
                          {mapping.vendor_sku}
                        </span>
                      )}
                    </td>
                    {/* Cost is field-filtered server-side, so a principal
                        without `view_financials` receives the row with the
                        price stripped. A dash reads as withheld; a zero would
                        read as free. */}
                    <td>
                      {mapping.unit_price == null
                        ? "—"
                        : new Intl.NumberFormat("en-IN", {
                            style: "currency",
                            currency: mapping.currency ?? "INR",
                            maximumFractionDigits: 2,
                          }).format(Number(mapping.unit_price))}
                    </td>
                    <td>
                      {mapping.lead_time_days
                        ? `${mapping.lead_time_days}d`
                        : "vendor default"}
                    </td>
                    <td>
                      <Quantity
                        baseQuantity={Number(mapping.min_order_quantity ?? 1)}
                        rungs={rungs}
                      />
                    </td>
                    <td>
                      {mapping.is_preferred && (
                        <Badge size="2xsmall" color="green">
                          Preferred
                        </Badge>
                      )}
                      {!mapping.is_active && (
                        <Badge size="2xsmall" color="grey">
                          Inactive
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "stock" && (
        <div className="px-6 py-6">
          {levels.length === 0 ? (
            <Empty
              title="Not stocked anywhere"
              detail="A dispatch of this item will fail until an opening balance exists."
              to="/stock"
              linkLabel="Post an opening balance"
            />
          ) : (
            <table className="w-full text-left txt-compact-small">
              <thead className="text-ui-fg-subtle">
                <tr>
                  <th className="py-2">Location</th>
                  <th>On hand</th>
                  <th>Reserved</th>
                  <th>Available</th>
                </tr>
              </thead>
              <tbody>
                {levels.map((level) => (
                  <tr
                    key={level.location_id}
                    className="border-t border-ui-border-base"
                  >
                    <td className="py-2">{locationName(level.location_id)}</td>
                    <td>
                      <Quantity
                        baseQuantity={Number(level.stocked_quantity)}
                        rungs={rungs}
                        stacked
                      />
                    </td>
                    <td>
                      <Quantity
                        baseQuantity={Number(level.reserved_quantity)}
                        rungs={rungs}
                        signed
                        stacked
                      />
                    </td>
                    <td className="font-medium">
                      <Quantity
                        baseQuantity={Number(level.available_quantity)}
                        rungs={rungs}
                        stacked
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Text size="small" className="mt-4 text-ui-fg-subtle">
            Adjustments and corrections stay on{" "}
            <Link to="/stock" className="text-ui-fg-interactive">
              Stock on Hand
            </Link>
            , which answers what is low across every item.
          </Text>
        </div>
      )}

      <Toaster />
    </Container>
  )
}

const Field = ({
  label,
  value,
}: {
  label: string
  value: React.ReactNode
}) => (
  <div className="flex flex-col gap-y-1">
    <Text size="small" weight="plus" className="text-ui-fg-subtle">
      {label}
    </Text>
    <div className="txt-compact-small">{value}</div>
  </div>
)

/**
 * A tab with nothing in it — because nobody has entered the data yet.
 *
 * Each of these absences is consequential rather than merely empty: an
 * unsourced item cannot be replenished, an unstocked one cannot be dispatched.
 * So each says what the gap costs and offers the action that closes it, rather
 * than reporting "no records found" and leaving.
 */
const Empty = ({
  title,
  detail,
  to,
  linkLabel,
}: {
  title: string
  detail: string
  to: string
  linkLabel: string
}) => (
  <div className="flex flex-col items-center gap-y-2 py-12 text-center">
    <Heading level="h2">{title}</Heading>
    <Text size="small" className="text-ui-fg-subtle max-w-md">
      {detail}
    </Text>
    <Link to={to} className="text-ui-fg-interactive txt-compact-small">
      {linkLabel} →
    </Link>
  </div>
)

const ItemDetailPageGated = () => (
  <ModuleGate resource="item_profile" label="Item">
    <ItemDetailPage />
  </ModuleGate>
)

export default ItemDetailPageGated
