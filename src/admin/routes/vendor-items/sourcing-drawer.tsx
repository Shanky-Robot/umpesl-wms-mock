import {
  Badge,
  Button,
  FocusModal,
  Heading,
  Input,
  Label,
  Text,
  Switch,
  toast,
} from "@medusajs/ui"
import { PlusMini } from "@medusajs/icons"
import { useMemo, useState } from "react"

import { PermissionGate } from "../../components/permission-gate"
import { SecureField } from "../../components/secure-field"
import {
  effectiveLeadTime,
  explainSelection,
  isLeadTimeProven,
  selectVendor,
  type SourcingCandidate,
} from "../../../modules/pom/vendor-selection"

/**
 * Map a vendor to an item, and explain which vendor currently wins (J4, S-09).
 *
 * **The "Selection today" strip is the point.** PA-17 defines a five-step
 * deterministic ladder; a list of vendors does not tell anyone which one the
 * engine will use or why. The strip states the outcome and the deciding rung,
 * and the exclusions panel names every vendor that was considered and dropped —
 * because a buyer who cannot see that will assume the mapping is missing and
 * create a duplicate.
 */

interface VendorItemRow {
  id: string
  vendor_id: string
  inventory_item_id: string
  vendor_sku: string | null
  unit_price: number | null
  lead_time_days: number | null
  min_order_quantity: number | null
  order_multiple: number | null
  case_pack_size: number | null
  pallet_size: number | null
  contract_id: string | null
  is_preferred: boolean
  is_active: boolean
}

interface VendorRow {
  id: string
  name: string
  status: string
  lead_time_days: number
}

export function SourcingDrawer({
  itemId,
  itemLabel,
  openForm = false,
  items,
  vendors,
  mappings,
  toCandidate,
  onClose,
  onSaved,
}: {
  itemId: string
  itemLabel: string
  /**
   * Open with the form already showing, even though an item was supplied.
   *
   * A row click means "show me this item"; arriving from an item page's
   * "Add a vendor" prompt means "let me add one to this item". Same itemId,
   * different request, so the caller states which.
   */
  openForm?: boolean
  items: { id: string; sku: string | null; title: string | null }[]
  vendors: VendorRow[]
  mappings: VendorItemRow[]
  toCandidate: (mapping: VendorItemRow) => SourcingCandidate
  onClose: () => void
  onSaved: () => void
}) {
  const [selectedItem, setSelectedItem] = useState(itemId)

  /**
   * Arriving with an item means the user clicked that row — they asked to see
   * it, not to add a vendor to it. The form starts closed and the item is
   * fixed. Arriving without one means they pressed "Map a Vendor", so the form
   * is the whole point and opens immediately.
   */
  const arrivedFromRow = Boolean(itemId)
  const [showForm, setShowForm] = useState(!itemId || openForm)
  const [vendorId, setVendorId] = useState("")
  const [vendorSku, setVendorSku] = useState("")
  const [unitPrice, setUnitPrice] = useState("")
  const [useOverride, setUseOverride] = useState(false)
  const [leadTime, setLeadTime] = useState("")
  const [moq, setMoq] = useState("1")
  const [isPreferred, setIsPreferred] = useState(false)
  const [saving, setSaving] = useState(false)

  /**
   * Mappings for the item currently chosen in the form — not for the item the
   * drawer was opened with. Those are the same thing when you arrive from a row
   * and diverge the moment you change the selector, which is exactly when the
   * panel below was previously wrong.
   */
  const itemMappings = useMemo(
    () =>
      selectedItem
        ? mappings.filter((m) => m.inventory_item_id === selectedItem)
        : [],
    [mappings, selectedItem]
  )

  const selection = useMemo(
    () => selectVendor(itemMappings.map(toCandidate), new Date()),
    [itemMappings, toCandidate]
  )

  /** What the chosen item is called, for the heading and the empty states. */
  const selectedLabel = useMemo(() => {
    if (!selectedItem) {
      return null
    }
    const match = items.find((item) => item.id === selectedItem)
    return match ? (match.title ?? match.sku ?? match.id) : itemLabel
  }, [items, selectedItem, itemLabel])

  const currentlyPreferred = itemMappings.find((m) => m.is_preferred)
  const chosenVendor = vendors.find((v) => v.id === vendorId)

  const handleSave = async (): Promise<void> => {
    if (!selectedItem || !vendorId) {
      toast.error("Pick an item and a vendor")
      return
    }
    if (!unitPrice || Number(unitPrice) < 0) {
      // Not a UI nicety: a mapping with no price is excluded from selection
      // entirely, because the engine cannot assess a minimum order value or a
      // budget ceiling without one.
      toast.error("A unit price is required — the engine excludes mappings without one")
      return
    }

    setSaving(true)
    try {
      const response = await fetch("/admin/vendor-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          vendor_id: vendorId,
          inventory_item_id: selectedItem,
          vendor_sku: vendorSku || undefined,
          unit_price: Number(unitPrice),
          lead_time_days: useOverride && leadTime ? Number(leadTime) : undefined,
          min_order_quantity: Number(moq) || 1,
          is_preferred: isPreferred,
          is_active: true,
        }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        // The single-preferred-vendor conflict surfaces as a 409 naming the
        // clashing vendor, so the message is worth showing verbatim.
        toast.error(data?.error?.message ?? "Could not save the mapping")
        return
      }

      toast.success("Sourcing saved")
      onSaved()
    } catch {
      toast.error("Could not save the mapping")
    } finally {
      setSaving(false)
    }
  }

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
                {arrivedFromRow ? `Sourcing — ${selectedLabel}` : "Map a vendor"}
              </Heading>
            </FocusModal.Title>
            {arrivedFromRow && (
              <Text size="small" className="text-ui-fg-subtle">
                Current vendor mappings and sourcing decision
              </Text>
            )}
          </div>
        </FocusModal.Header>

        <FocusModal.Body className="px-6 py-4 flex flex-col gap-6 overflow-y-auto">
          {/* ── Selection today ───────────────────────────────────────────
              Always rendered. Hiding it when nothing is mapped left the user
              looking at silence, unable to tell "no vendors yet" apart from
              "the mappings failed to load". */}
          <div className="border-ui-border-base rounded-lg border p-4">
            {!selectedItem ? (
              <>
                <Heading level="h3">Selection today</Heading>
                <Text className="text-ui-fg-subtle mt-1" size="small">
                  Choose an item below and this will show which vendor the engine
                  would use for it today, and why.
                </Text>
              </>
            ) : itemMappings.length === 0 ? (
              <>
                <Heading level="h3">Selection today</Heading>
                <Text className="text-ui-fg-subtle mt-1" size="small">
                  No vendor is mapped to {selectedLabel}, so the engine reports
                  <strong> no_vendor</strong> and cannot order it. Map one below.
                </Text>
              </>
            ) : (
              <>
              <div className="mb-2 flex items-center gap-2">
                <Heading level="h3">Selection today</Heading>
                {selection.chosen && (
                  <Badge color="green">{selection.chosen.vendor_name}</Badge>
                )}
              </div>
              <Text className="text-ui-fg-subtle" size="small">
                {explainSelection(selection)}
              </Text>

              {selection.chosen && (
                <div className="mt-3 flex flex-col gap-1">
                  <Text size="small">
                    Lead time {effectiveLeadTime(selection.chosen)} days
                    {selection.chosen.lead_time_days != null
                      ? ` (item override — vendor default is ${selection.chosen.vendor_lead_time_days})`
                      : " (vendor default)"}
                  </Text>
                  <Text size="small" className="text-ui-fg-subtle">
                    {isLeadTimeProven(selection.chosen)
                      ? `Spread ±${selection.chosen.lead_time_stddev_days} days · ${selection.chosen.lead_time_observation_count} observations`
                      : `Spread not yet proven — ${selection.chosen.lead_time_observation_count} observation(s). The engine will buffer pessimistically.`}
                  </Text>
                </div>
              )}

              {selection.excluded.length > 0 && (
                <div className="mt-4">
                  <Text size="small" className="text-ui-fg-subtle mb-1">
                    Excluded from consideration
                  </Text>
                  {selection.excluded.map((exclusion) => (
                    <Text
                      key={exclusion.candidate.vendor_item_id}
                      size="small"
                      className="text-ui-fg-muted"
                    >
                      · {exclusion.candidate.vendor_name} — {exclusion.detail}
                    </Text>
                  ))}
                </div>
              )}
              </>
            )}
          </div>

          {/* ── What is already mapped ──────────────────────────────────
              The panel above names the winner; this names everyone. Without it
              the drawer showed an outcome and no workings, so a buyer could not
              tell an unmapped item from one whose vendors were all excluded —
              and would map a duplicate. */}
          {selectedItem && itemMappings.length > 0 && (
            <div className="flex flex-col gap-2">
              <Heading level="h3">
                Vendors mapped to {selectedLabel} ({itemMappings.length})
              </Heading>
              <div className="border-ui-border-base divide-ui-border-base divide-y rounded-lg border">
                {itemMappings.map((mapping) => {
                  const vendor = vendors.find((v) => v.id === mapping.vendor_id)
                  return (
                    <div
                      key={mapping.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <Text size="small" weight="plus">
                          {vendor?.name ?? mapping.vendor_id}
                        </Text>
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
                      </div>
                      <Text size="small" className="text-ui-fg-subtle">
                        {mapping.unit_price != null
                          ? `₹${mapping.unit_price}`
                          : "no price"}
                        {" · "}
                        {mapping.lead_time_days ?? vendor?.lead_time_days ?? "—"}d
                        {" · MOQ "}
                        {mapping.min_order_quantity ?? 1}
                      </Text>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* ── Adding a vendor ──────────────────────────────────────────
              Behind a button when the drawer opened on a specific item: the
              request was "show me this", and a form sitting open answers a
              question nobody asked. It opens straight away when the drawer was
              opened by "Map a Vendor", because there the form IS the request. */}
          {!showForm && (
            <div className="flex flex-col gap-2">
              <PermissionGate resource="vendor_item" action="create">
                <Button variant="secondary" onClick={() => setShowForm(true)}>
                  <PlusMini />
                  {itemMappings.length > 0
                    ? "Map another vendor"
                    : "Map a vendor"}
                </Button>
              </PermissionGate>
              {itemMappings.length === 0 && (
                <Text size="small" className="text-ui-fg-subtle">
                  Until one is mapped the reorder engine cannot order this item
                  at all — it reports <strong>no_vendor</strong> and moves on.
                </Text>
              )}
            </div>
          )}

          {showForm && (
            <>
          <Heading level="h3">
            {itemMappings.length > 0 ? "Map another vendor" : "Map a vendor"}
          </Heading>

          <div className="flex flex-col gap-2">
            <Label htmlFor="src-item">Item</Label>
            {arrivedFromRow ? (
              // Not a disabled select: a control you cannot use still invites
              // you to try. The item is simply stated.
              <Text size="small" className="text-ui-fg-base">
                {selectedLabel}
              </Text>
            ) : (
            <select
              id="src-item"
              className="bg-ui-bg-field border-ui-border-base txt-compact-small rounded-md border px-3 py-2"
              value={selectedItem}
              onChange={(event) => setSelectedItem(event.target.value)}
            >
              {/* A native select with no matching value shows its first option,
                  which is how an unscoped drawer ended up claiming to be about
                  whichever item sorted first. */}
              <option value="">Choose an item…</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title ?? item.sku ?? item.id}
                  {item.title && item.sku ? ` · ${item.sku}` : ""}
                </option>
              ))}
            </select>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="src-vendor">Vendor</Label>
            <select
              id="src-vendor"
              className="bg-ui-bg-field border-ui-border-base txt-compact-small rounded-md border px-3 py-2"
              value={vendorId}
              onChange={(event) => setVendorId(event.target.value)}
            >
              <option value="">Select a vendor</option>
              {vendors.map((vendor) => (
                // Unavailable vendors are shown with the reason, never hidden —
                // hiding one invites a duplicate mapping.
                <option key={vendor.id} value={vendor.id}>
                  {vendor.name}
                  {vendor.status !== "active" ? ` — ${vendor.status}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="src-sku">Vendor SKU</Label>
              <Input
                id="src-sku"
                value={vendorSku}
                onChange={(event) => setVendorSku(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="src-price">Unit price</Label>
              {/* Confidential (SC-2): absent, not blank, without the grant. */}
              <SecureField
                module="vendor_item"
                field="unit_price"
                value={unitPrice}
                render={(_value, { canEdit }) => (
                  <Input
                    id="src-price"
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={unitPrice}
                    onChange={(event) => setUnitPrice(event.target.value)}
                  />
                )}
              />
            </div>
          </div>

          {/*
            Minimum order quantity only.

            "Multiple" and "Case pack" were removed from this form: the
            packaging ladder already models pack sizes properly — as tiers with
            conversion factors and their own rates — so asking for a case size
            here recorded the same fact a second time, in a shape that could
            disagree with the ladder and had no price attached.

            The COLUMNS remain, and the engine still rounds by them, so existing
            mappings behave exactly as before. They are the natural home for a
            per-vendor ladder later, when a vendor needs their own tiers rather
            than a single flat rate.
          */}
          <div>
            <Heading level="h3" className="mb-2">
              Order constraints
            </Heading>
            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="src-moq">MOQ</Label>
                <Input
                  id="src-moq"
                  type="number"
                  min={1}
                  value={moq}
                  onChange={(event) => setMoq(event.target.value)}
                />
              </div>
            </div>
            <Text size="small" className="text-ui-fg-subtle mt-2">
              The smallest quantity this vendor will accept. An order below it is
              raised to meet it, which can breach a shelf-life cap — the engine
              flags that rather than resolving it.
            </Text>
          </div>

          <div>
            <Heading level="h3" className="mb-2">
              Lead time
            </Heading>
            <div className="flex items-center gap-2">
              <Switch
                id="src-override"
                checked={useOverride}
                onCheckedChange={setUseOverride}
              />
              <Label htmlFor="src-override" className="cursor-pointer">
                Override for this item
                {chosenVendor
                  ? ` (vendor default is ${chosenVendor.lead_time_days} days)`
                  : ""}
              </Label>
            </div>
            {useOverride && (
              <Input
                type="number"
                min={0}
                className="mt-2 w-32"
                placeholder="days"
                value={leadTime}
                onChange={(event) => setLeadTime(event.target.value)}
              />
            )}
            <Text size="small" className="text-ui-fg-subtle mt-2">
              One vendor rarely has one lead time across their catalogue. The
              item value is the meaningful one when you know it.
            </Text>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Switch
                id="src-preferred"
                checked={isPreferred}
                onCheckedChange={setIsPreferred}
              />
              <Label htmlFor="src-preferred" className="cursor-pointer">
                Preferred supplier for this item
              </Label>
            </div>
            {isPreferred && currentlyPreferred && (
              <Text size="small" className="text-ui-fg-error">
                {vendors.find((v) => v.id === currentlyPreferred.vendor_id)?.name ??
                  "Another vendor"}{" "}
                is currently preferred. Saving moves the flag.
              </Text>
            )}
          </div>
            </>
          )}
        </FocusModal.Body>

        <FocusModal.Footer>
          <Button variant="secondary" onClick={onClose}>
            {showForm ? "Cancel" : "Close"}
          </Button>
          {/* Saving is only meaningful while the form is open. Offering it on a
              read-only view invites a click that does nothing. */}
          {showForm && (
            <Button variant="primary" isLoading={saving} onClick={handleSave}>
              Save Mapping
            </Button>
          )}
        </FocusModal.Footer>
      </FocusModal.Content>
    </FocusModal>
  )
}
