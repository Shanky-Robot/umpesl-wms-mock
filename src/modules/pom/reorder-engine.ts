/**
 * Reorder suggestion engine (F4.1 §4.1, §5).
 *
 * A PURE function over injected data — no container, no database, no clock
 * beyond what the caller passes. That is deliberate: this is the component
 * forecasting will later replace a single term inside (NFR-4), so it has to be
 * cheap to re-verify and impossible to make non-deterministic.
 *
 * The maths is a transparent moving average rather than a model, because a
 * buyer will not act on a number they cannot interrogate. Every term behind the
 * decision comes back in the result (FR-28).
 */

import { MovementType, type MovementTypeValue } from "./models/stock-movement"
import type {
  ConsumptionSummary,
  ConsumingMovement,
  ReorderInput,
  ReorderSuggestion,
  ReorderVendor,
} from "./types"

const MS_PER_DAY = 86_400_000

/**
 * Movement types that count as CONSUMPTION for replenishment.
 *
 * Deliberately different from what forecasting will count: wastage is here,
 * because binned stock still has to be replaced on the shelf. Forecasting must
 * exclude it or it learns to predict spoilage as if it were sales (FR-21,
 * EC-13). Same ledger, two questions — which is exactly why the ledger keeps
 * the movement types separate rather than netting them.
 *
 * Transfers are excluded: stock leaving one location arrives at another, so
 * counting them as demand would double-order across the network.
 */
const CONSUMING_TYPES: MovementTypeValue[] = [
  MovementType.INDENT_ISSUE,
  MovementType.WASTAGE,
]

/** A negative adjustment is consumption; a positive one is a correction upward. */
function isConsuming(movement: ConsumingMovement): boolean {
  if (movement.movement_type === MovementType.ADJUSTMENT) {
    return Number(movement.quantity) < 0
  }
  return CONSUMING_TYPES.includes(movement.movement_type as MovementTypeValue)
}

/**
 * Reduce raw ledger rows to the two numbers the engine needs.
 *
 * The two are derived from DIFFERENT subsets, and that is the crux of EC-5:
 *
 * - **`history_days`** comes from ANY movement in the window — a receipt counts.
 *   It answers "have we been watching this item here?", which is what separates
 *   "no data" from "data showing nothing sold". Deriving it from consuming
 *   movements alone would make `no_demand` unreachable: zero consumption would
 *   always also mean zero history, and an item stocked for two months and never
 *   sold would report `insufficient_history` for ever.
 * - **`consumption_rate_per_day`** comes only from movements that REMOVE stock
 *   for a reason other than transfer.
 *
 * The rate divides by the history that actually EXISTS, not by the width of the
 * window: three days of data over a thirty-day window would otherwise report a
 * tenth of the real rate and quietly under-order. Floored at 1 day once any
 * movement is present, so same-day data is not reported as no history at all.
 *
 * @param movements Ledger rows for one item at one location, any order.
 * @param windowDays The rule's `consumption_window_days`.
 * @param now Reference point — injected so the function stays pure.
 */
export function summariseConsumption(
  movements: ConsumingMovement[],
  windowDays: number,
  now: Date
): ConsumptionSummary {
  const cutoff = now.getTime() - windowDays * MS_PER_DAY

  const inWindow = movements.filter((movement) => {
    const at = new Date(movement.occurred_at).getTime()
    return at >= cutoff && at <= now.getTime()
  })

  if (inWindow.length === 0) {
    // Nothing observed in the window at all. NOT an assumption of zero demand
    // (EC-5) — conflating the two would suppress the item for ever, silently.
    return { consumption_rate_per_day: 0, history_days: 0 }
  }

  const earliest = Math.min(
    ...inWindow.map((movement) => new Date(movement.occurred_at).getTime())
  )
  const observedDays = Math.max(
    1,
    Math.min(windowDays, Math.ceil((now.getTime() - earliest) / MS_PER_DAY))
  )

  const consumed = inWindow
    .filter(isConsuming)
    .reduce((total, movement) => total + Math.abs(Number(movement.quantity)), 0)

  return {
    consumption_rate_per_day: consumed / observedDays,
    history_days: observedDays,
  }
}

/** Item-level lead time when the mapping carries one, else the vendor default. */
function resolveLeadTime(vendor: ReorderVendor): {
  lead_time_days: number
  lead_time_source: "vendor_item" | "vendor_default"
} {
  return vendor.item_lead_time_days != null
    ? {
        lead_time_days: vendor.item_lead_time_days,
        lead_time_source: "vendor_item",
      }
    : { lead_time_days: vendor.lead_time_days, lead_time_source: "vendor_default" }
}

/**
 * Round an order up to something the vendor will actually accept.
 *
 * The minimum is applied BEFORE the multiple, so a 10-unit shortfall against a
 * 50 minimum in packs of 24 becomes 72 — the first whole pack at or above the
 * minimum — rather than 48, which the vendor would reject (EC-10).
 */
function normaliseQuantity(
  raw: number,
  vendor: ReorderVendor
): { quantity: number; raised: boolean } {
  const minimum = Math.max(1, vendor.min_order_quantity)
  const multiple = Math.max(1, vendor.order_multiple)

  const raised = raw < minimum
  const atLeastMinimum = Math.max(raw, minimum)

  return {
    quantity: Math.ceil(atLeastMinimum / multiple) * multiple,
    raised,
  }
}

/**
 * Decide whether an item at a location needs reordering, and by how much.
 *
 * Precedence: an explicit `reorder_point` OVERRIDES the cover calculation
 * (§4.1). That is what makes the rule usable on day one — a threshold needs no
 * consumption history, where days-of-cover cannot be computed without a rate.
 *
 * @param input Everything the decision depends on. Never mutated.
 */
export function evaluateReorder(input: ReorderInput): ReorderSuggestion {
  const { rule, vendor } = input

  const available = input.stocked_quantity - input.reserved_quantity
  const onOrder = input.incoming_quantity
  const position = available + onOrder
  const effectiveStock = position - rule.safety_stock

  const decisionBasis =
    rule.reorder_point != null ? "reorder_point" : "days_of_cover"

  const base = {
    inventory_item_id: input.inventory_item_id,
    location_id: input.location_id,
    available,
    on_order: onOrder,
    safety_stock: rule.safety_stock,
    effective_stock: effectiveStock,
    consumption_rate_per_day: input.consumption_rate_per_day,
    history_days: input.history_days,
    decision_basis: decisionBasis,
    max_quantity: rule.max_quantity,
  } as const

  // Nothing can be sourced, so there is no suggestion to make — but the item is
  // reported rather than skipped, or an unmapped item stays invisible (EC-4).
  if (!vendor) {
    return {
      ...base,
      vendor_id: null,
      lead_time_days: null,
      lead_time_source: null,
      days_of_cover: coverOf(effectiveStock, input.consumption_rate_per_day),
      status: "no_vendor",
      should_order: false,
      suggested_quantity: null,
      quantity_raised_to_minimum: false,
    }
  }

  const { lead_time_days, lead_time_source } = resolveLeadTime(vendor)

  // Top the position back up to the order-up-to level. Computed whether or not
  // an order is suggested — "what would I order?" is a fair question to ask of
  // a row that is currently fine.
  const { quantity, raised } = normaliseQuantity(
    rule.max_quantity - available - onOrder,
    vendor
  )

  const sourced = {
    ...base,
    vendor_id: vendor.vendor_id,
    lead_time_days,
    lead_time_source,
    suggested_quantity: quantity,
    quantity_raised_to_minimum: raised,
  }

  if (rule.reorder_point != null) {
    // A threshold needs no rate, so thin history is not a reason to withhold
    // the decision — the evaluation really is complete.
    return {
      ...sourced,
      days_of_cover: coverOf(effectiveStock, input.consumption_rate_per_day),
      status: "ok",
      should_order: position <= rule.reorder_point,
    }
  }

  if (input.history_days <= 0) {
    return {
      ...sourced,
      days_of_cover: null,
      status: "insufficient_history",
      should_order: false,
    }
  }

  if (input.consumption_rate_per_day <= 0) {
    // A full window of genuine zeroes. Unlike the case above, this is a real
    // answer: a legitimate reason to stop stocking the item.
    return {
      ...sourced,
      days_of_cover: null,
      status: "no_demand",
      should_order: false,
    }
  }

  const daysOfCover = coverOf(effectiveStock, input.consumption_rate_per_day)

  return {
    ...sourced,
    days_of_cover: daysOfCover,
    status: "ok",
    should_order: (daysOfCover ?? 0) <= lead_time_days,
  }
}

/**
 * Days the effective stock will last, or null when there is no rate to divide
 * by. Floored at zero: a buffer larger than the stock on hand means no cover,
 * not negative cover, and a negative number here would read as a data error.
 */
function coverOf(effectiveStock: number, ratePerDay: number): number | null {
  if (ratePerDay <= 0) {
    return null
  }
  return Math.max(0, effectiveStock) / ratePerDay
}
