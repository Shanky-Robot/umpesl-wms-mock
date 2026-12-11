import {
  Badge,
  Button,
  Container,
  Heading,
  IconButton,
  Input,
  Label,
  Select,
  Text,
  Toaster,
  toast,
} from "@medusajs/ui"
import { PlusMini, Trash } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"

import { PermissionGate } from "./permission-gate"

/**
 * An item's packaging ladder and its tier rates (F6.1 S3 + S4).
 *
 * Extracted from its own route in F7.0 so it can live as a tab on the item it
 * describes. The item is a prop, not a picker: arriving here already knowing
 * which item you meant is the whole point of consolidating onto Items.
 *
 * **The ladder is drawn as a ladder.** Tiers ascend, each rung connected to the
 * one below, and the tier number is assigned rather than typed — which removes
 * the "tiers must run in sequence" error as something a user can commit at all.
 *
 * **Rates are shown three ways at once:** per pack, per pack of the tier below,
 * and per base unit. Those are three views of one number, and the per-base
 * figure is the only one that compares across tiers — a carton at ₹2,496 tells
 * you nothing until you know it is ₹26 a bottle.
 *
 * All three are computed, never stored. A stored per-previous figure is a second
 * copy of what the factor and rate already say, and the two drift the moment
 * either changes — which is precisely the failure this feature exists to avoid.
 */

interface UnitRow {
  id: string
  code: string
  name: string
  category: string
  is_active: boolean
}

interface RungRow {
  id: string
  inventory_item_id: string
  packaging_unit_id: string
  tier: number
  conversion_factor: number
  is_default_sales_unit: boolean
  unit: UnitRow | null
}

interface PriceRow {
  id: string | null
  product_packaging_id: string
  rate: string | number | null
  currency: string
  is_derived: boolean
}

/** An inventory item — the stock-keeping thing. One per variant. */
interface ItemOption {
  id: string
  sku: string | null
  title: string | null
}

/** Two decimals, Indian grouping — display only; never fed back into a write. */
const money = (value: string | number | null): string =>
  value === null || value === ""
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }).format(Number(value))

interface PackagingLadderEditorProps {
  /** The inventory item whose ladder this is. */
  inventoryItemId: string
}

export function PackagingLadderEditor({
  inventoryItemId,
}: PackagingLadderEditorProps) {
  const itemId = inventoryItemId
  const [units, setUnits] = useState<UnitRow[]>([])
  const [rungs, setRungs] = useState<RungRow[]>([])
  const [prices, setPrices] = useState<PriceRow[]>([])
  const [loading, setLoading] = useState(false)
    /**
   * `per` is the rung the quantity is counted in — "4 cases" rather than
   * "96 packets".
   *
   * Asking for the base-unit total makes the user do the multiplication, and a
   * carton entered as 96 when it should be 144 looks entirely ordinary. Letting
   * them say what they actually know — a carton holds four cases — moves the
   * arithmetic to the machine. The stored factor is still relative to tier 1,
   * because chained factors would drift the day a case size changed.
   */
  const [draft, setDraft] = useState<
    { unit: string; factor: string; per: string } | null
  >(null)
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({})

  useEffect(() => {
    void (async () => {
      const unitRes = await fetch(
        "/admin/packaging-units?limit=500&is_active=true",
        { credentials: "include" }
      )
      const unitBody = await unitRes.json().catch(() => ({}))
      setUnits(unitBody.packaging_units ?? [])
    })()
  }, [])

  const load = useCallback(async (id: string) => {
    if (!id) {
      setRungs([])
      setPrices([])
      return
    }
    setLoading(true)
    try {
      const [ladderRes, priceRes] = await Promise.all([
        fetch(`/admin/product-packaging?inventory_item_id=${id}`, {
          credentials: "include",
        }),
        fetch(`/admin/packaging-prices?inventory_item_id=${id}`, {
          credentials: "include",
        }),
      ])
      const ladderBody = await ladderRes.json().catch(() => ({}))
      const priceBody = await priceRes.json().catch(() => ({}))
      setRungs(ladderBody.product_packaging ?? [])
      setPrices(priceBody.packaging_prices ?? [])
      setRateDrafts({})
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(itemId)
  }, [itemId, load])

  const ordered = useMemo(
    () => [...rungs].sort((a, b) => a.conversion_factor - b.conversion_factor),
    [rungs]
  )
  const nextTier = ordered.length === 0 ? 1 : Math.max(...ordered.map((r) => r.tier)) + 1
  const largestFactor =
    ordered.length === 0 ? 0 : ordered[ordered.length - 1].conversion_factor

  /** Units not already on the ladder — invariant I4, prevented rather than reported. */
  const availableUnits = units.filter(
    (unit) => !rungs.some((rung) => rung.packaging_unit_id === unit.id)
  )

  /** The rung a new tier's quantity is being counted in; null means base units. */
  const perRung = draft?.per
    ? ordered.find((rung) => rung.packaging_unit_id === draft.per) ?? null
    : null

  /** Quantity × whatever it is counted in = the factor actually stored. */
  const draftFactor = draft
    ? Number(draft.factor || 0) * (perRung?.conversion_factor ?? 1)
    : 0

  const priceFor = (rungId: string): PriceRow | undefined =>
    prices.find((price) => price.product_packaging_id === rungId)

  const saveRung = async () => {
    if (!draft) return
    const factor = draftFactor

    const response = await fetch("/admin/product-packaging", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inventory_item_id: itemId,
        packaging_unit_id: draft.unit,
        tier: nextTier,
        conversion_factor: factor,
      }),
    })

    if (!response.ok) {
      const body = await response.json().catch(() => null)
      // The invariant message names both units and both numbers, so it is shown
      // as-is rather than replaced with something generic.
      toast.error(body?.error?.message ?? "Couldn't add the tier")
      return
    }

    setDraft(null)
    await load(itemId)
  }

  const removeRung = async (rung: RungRow) => {
    const response = await fetch(`/admin/product-packaging/${rung.id}`, {
      method: "DELETE",
      credentials: "include",
    })
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      toast.error(body?.error?.message ?? "Couldn't remove the tier")
      return
    }
    await load(itemId)
  }

  const saveRate = async (rung: RungRow) => {
    const value = rateDrafts[rung.id]
    if (value === undefined || value === "") return

    const response = await fetch("/admin/packaging-prices", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_packaging_id: rung.id,
        rate: value,
        basis: "absolute",
      }),
    })
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      toast.error(body?.error?.message ?? "Couldn't save the rate")
      return
    }
    toast.success(`${rung.unit?.code ?? "Tier"} rate saved`)
    await load(itemId)
  }

  /**
   * Drop a typed rate so the tier derives from tier 1 again.
   *
   * Deleting the row rather than setting `is_derived` back to true: a derived
   * rate is never stored, so leaving a row behind would freeze this tier at
   * today's figure the next time tier 1 moves.
   */
  const revertToDerived = async (rung: RungRow, price: PriceRow) => {
    if (!price.id) return

    const response = await fetch(`/admin/packaging-prices/${price.id}`, {
      method: "DELETE",
      credentials: "include",
    })
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      toast.error(body?.error?.message ?? "Couldn't revert the rate")
      return
    }
    toast.success(`${rung.unit?.code ?? "Tier"} now derives from tier 1`)
    await load(itemId)
  }

  return (
    <div>

      {itemId && loading && (
        <div className="px-6 py-8">
          <Text className="text-ui-fg-subtle">Loading ladder…</Text>
        </div>
      )}

      {itemId && !loading && (
        <div className="px-6 py-6">
          {ordered.length === 0 && (
            <div className="flex flex-col items-center gap-y-3 py-8 text-center">
              <Heading level="h2">No packaging ladder</Heading>
              <Text size="small" className="text-ui-fg-subtle max-w-md">
                Start with the smallest unit you sell. Everything above it is
                measured in multiples of that unit.
              </Text>
            </div>
          )}

          <div className="flex flex-col gap-y-3">
            {ordered.map((rung, index) => {
              const price = priceFor(rung.id)
              const previous = index > 0 ? ordered[index - 1] : null
              const perPrevious =
                previous && price?.rate != null
                  ? Number(price.rate) /
                    (rung.conversion_factor / previous.conversion_factor)
                  : null
              const perBase =
                price?.rate != null
                  ? Number(price.rate) / rung.conversion_factor
                  : null

              // What derivation alone would have produced for this tier —
              // always from tier 1, never chained through the tier below.
              const baseRate =
                ordered[0] && priceFor(ordered[0].id)?.rate != null
                  ? Number(priceFor(ordered[0].id)?.rate)
                  : null
              const derived =
                baseRate === null ? null : baseRate * rung.conversion_factor

              const variance =
                index > 0 &&
                price &&
                !price.is_derived &&
                price.rate != null &&
                derived
                  ? (() => {
                      const gap = (Number(price.rate) - derived) / derived
                      // A rate that lands exactly on the derived figure is a
                      // deliberate choice too, but "0% above" is noise.
                      if (Math.abs(gap) < 0.00005) {
                        return null
                      }
                      return {
                        percent: Math.abs(gap * 100).toFixed(1),
                        direction: gap < 0 ? ("below" as const) : ("above" as const),
                        derived,
                      }
                    })()
                  : null

              return (
                <div key={rung.id} className="flex flex-col">
                  {index > 0 && (
                    // The connector is what makes this read as a ladder rather
                    // than a list of rows that happen to be sorted.
                    <div className="ml-8 h-3 w-px bg-ui-border-base" />
                  )}
                  <div className="rounded-lg border border-ui-border-base p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-x-3">
                        <Badge size="2xsmall">Tier {rung.tier}</Badge>
                        <Text weight="plus">
                          {rung.unit?.name ?? rung.packaging_unit_id}
                        </Text>
                        <Text size="small" className="text-ui-fg-subtle">
                          × {rung.conversion_factor}
                          {index > 0 && ordered[0]?.unit
                            ? ` ${ordered[0].unit.name.toLowerCase()}s`
                            : " (base unit)"}
                          {/* The "· N cases" aside is only worth showing when
                              the tier below is NOT the base unit — otherwise it
                              repeats the figure immediately to its left. */}
                          {previous && previous.conversion_factor > 1
                            ? ` · ${
                                rung.conversion_factor / previous.conversion_factor
                              } ${previous.unit?.name.toLowerCase() ?? "unit"}s`
                            : ""}
                        </Text>
                      </div>

                      <div className="flex items-center gap-x-2">
                        <Input
                          size="small"
                          className="w-36"
                          placeholder="Rate per pack"
                          value={
                            rateDrafts[rung.id] ??
                            (price?.rate != null ? String(price.rate) : "")
                          }
                          onChange={(event) =>
                            setRateDrafts({
                              ...rateDrafts,
                              [rung.id]: event.target.value,
                            })
                          }
                        />
                        <PermissionGate
                          resource="product_packaging_price"
                          action="update"
                        >
                          <Button
                            size="small"
                            variant="secondary"
                            disabled={rateDrafts[rung.id] === undefined}
                            onClick={() => void saveRate(rung)}
                          >
                            Save
                          </Button>
                        </PermissionGate>
                        <PermissionGate resource="product_packaging" action="delete">
                          <IconButton
                            size="small"
                            variant="transparent"
                            // Only the top rung may go: removing a middle one
                            // would leave a gap the ladder cannot have.
                            disabled={index !== ordered.length - 1}
                            onClick={() => void removeRung(rung)}
                          >
                            <Trash />
                          </IconButton>
                        </PermissionGate>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <Text size="small" className="text-ui-fg-subtle">
                        Per {rung.unit?.name.toLowerCase() ?? "pack"}:{" "}
                        <span className="text-ui-fg-base">{money(price?.rate ?? null)}</span>
                      </Text>
                      {/* Only shown when the tier below is not the base unit —
                          for tier 2 the two figures are identical, and printing
                          "per bottle" twice reads as a rendering fault. */}
                      {previous && previous.conversion_factor > 1 && (
                        <Text size="small" className="text-ui-fg-subtle">
                          Per {previous.unit?.name.toLowerCase() ?? "unit"}:{" "}
                          <span className="text-ui-fg-base">{money(perPrevious)}</span>
                        </Text>
                      )}
                      {index > 0 && (
                        <Text size="small" className="text-ui-fg-subtle">
                          Per {ordered[0]?.unit?.name.toLowerCase() ?? "base unit"}:{" "}
                          <span className="text-ui-fg-base">{money(perBase)}</span>
                        </Text>
                      )}
                      {price && (
                        <Badge size="2xsmall" color={price.is_derived ? "grey" : "blue"}>
                          {price.is_derived ? "≡ derived" : "✎ set manually"}
                        </Badge>
                      )}
                      {/* The variance is the whole point of distinguishing a
                          typed rate from a calculated one: it says how big the
                          commercial decision was, in both percent and money. */}
                      {variance && (
                        <Text
                          size="small"
                          className={
                            variance.direction === "below"
                              ? "text-ui-tag-green-text"
                              : "text-ui-tag-orange-text"
                          }
                        >
                          {variance.percent}% {variance.direction} derived{" "}
                          {money(variance.derived)}
                        </Text>
                      )}
                      {price && !price.is_derived && index > 0 && (
                        <PermissionGate
                          resource="product_packaging_price"
                          action="delete"
                        >
                          <Button
                            size="small"
                            variant="transparent"
                            // Without a way back, one typed number opts this
                            // tier out of derivation permanently.
                            onClick={() => void revertToDerived(rung, price)}
                          >
                            ↺ Use derived rate
                          </Button>
                        </PermissionGate>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {draft && (
            <div className="mt-3 rounded-lg border border-dashed border-ui-border-strong p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <Label size="small" weight="plus">
                    Tier {nextTier} unit
                  </Label>
                  <Select
                    value={draft.unit}
                    onValueChange={(value) => setDraft({ ...draft, unit: value })}
                  >
                    <Select.Trigger className="mt-1 w-48">
                      <Select.Value placeholder="Choose a unit" />
                    </Select.Trigger>
                    <Select.Content>
                      {availableUnits.map((unit) => (
                        <Select.Item key={unit.id} value={unit.id}>
                          {unit.name}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
                <div>
                  <Label size="small" weight="plus">
                    {nextTier === 1 ? "Base unit — always × 1" : "How many"}
                  </Label>
                  <Input
                    className="mt-1 w-28"
                    type="number"
                    min={1}
                    disabled={nextTier === 1}
                    value={nextTier === 1 ? "1" : draft.factor}
                    onChange={(event) =>
                      setDraft({ ...draft, factor: event.target.value })
                    }
                  />
                </div>

                {nextTier > 1 && (
                  <div>
                    <Label size="small" weight="plus">
                      of
                    </Label>
                    {/* Every rung already on the ladder is offerable, so a
                        carton can be "4 cases" or "144 packets" — whichever the
                        person actually knows. */}
                    <Select
                      value={draft.per}
                      onValueChange={(value) => setDraft({ ...draft, per: value })}
                    >
                      <Select.Trigger className="mt-1 w-44">
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Content>
                        {ordered.map((rung) => (
                          <Select.Item
                            key={rung.packaging_unit_id}
                            value={rung.packaging_unit_id}
                          >
                            {rung.unit?.name ?? rung.packaging_unit_id}
                            {rung.conversion_factor > 1
                              ? ` (× ${rung.conversion_factor})`
                              : ""}
                          </Select.Item>
                        ))}
                      </Select.Content>
                    </Select>
                  </div>
                )}
                <Button
                  size="small"
                  disabled={
                    !draft.unit || (nextTier > 1 && draftFactor <= largestFactor)
                  }
                  onClick={() => void saveRung()}
                >
                  Add tier
                </Button>
                <Button size="small" variant="secondary" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
              </div>
              {nextTier > 1 && (
                <Text size="small" className="mt-2 text-ui-fg-subtle">
                  {draftFactor > 0 ? (
                    <>
                      {/* The arithmetic, done and shown. This is the whole
                          point of the "of" selector — the user states what they
                          know and reads back what it means. */}
                      = <strong>{draftFactor}</strong>{" "}
                      {ordered[0]?.unit?.name.toLowerCase() ?? "base units"}
                      {draftFactor <= largestFactor && (
                        <> — must be more than {largestFactor}</>
                      )}
                    </>
                  ) : (
                    <>A bigger tier has to hold more than the one below it.</>
                  )}
                </Text>
              )}
            </div>
          )}

          {!draft && (
            <PermissionGate resource="product_packaging" action="create">
              <Button
                className="mt-4"
                size="small"
                variant="secondary"
                // No units left means the ladder cannot grow; the master is
                // where new ones come from, so the button goes away entirely.
                disabled={availableUnits.length === 0}
                onClick={() =>
                  setDraft({
                    unit: "",
                    factor: nextTier === 1 ? "1" : "",
                    // The tier directly below is what people count in most
                    // often — a carton is four cases before it is 144 packets.
                    per:
                      ordered[ordered.length - 1]?.packaging_unit_id ?? "",
                  })
                }
              >
                <PlusMini />
                {ordered.length === 0 ? "Set base unit" : `Add tier ${nextTier}`}
              </Button>
            </PermissionGate>
          )}
        </div>
      )}

      <Toaster />
    </div>
  )
}
