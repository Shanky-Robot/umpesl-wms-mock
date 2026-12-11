/**
 * When stock runs out, and the last day you can still do something about it
 * (F5.1 §4.4) — pure, like the arithmetic it sits beside.
 *
 * **Why the walk is spelled out rather than approximated.** "Project forward"
 * with unstated inputs is exactly where two implementations diverge and both
 * look correct. The loop applies three things and nothing else: scheduled
 * receipts on their expected dates, demand overrides where they apply, and the
 * mean daily demand on every other day.
 *
 * **Why the dates are not the reorder point restated.** `ROP` answers *whether*
 * to order — it includes `R`, the time until you could next react. The date
 * question is different: how long do goods take to arrive? That is `L + T`.
 * The FRD's `latest_safe = depletion − P` double-counts `R`, ordering a day or
 * more early for no reason, often on a day the vendor does not accept orders.
 * Snapping back to a calendar slot handles that constraint directly instead.
 */

const MS_PER_DAY = 86_400_000

/** Default projection horizon. Beyond this, `d̄` is fiction rather than forecast. */
export const DEFAULT_HORIZON_DAYS = 180

export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat"

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]

/**
 * Midnight UTC on the day of `date`.
 *
 * Every comparison here is normalised first. An earlier version of the demand
 * window compared raw timestamps and produced a 29-day window where the caller
 * asked for 30, because the ends of the range were taken at different times of
 * day. Days are the unit; anything finer is noise that only ever subtracts.
 */
export function startOfDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  )
}

export function addDays(date: Date, days: number): Date {
  return new Date(startOfDay(date).getTime() + days * MS_PER_DAY)
}

/** Whole days from `from` to `to`, both normalised to day boundaries. */
export function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (startOfDay(to).getTime() - startOfDay(from).getTime()) / MS_PER_DAY
  )
}

export function weekdayOf(date: Date): Weekday {
  return WEEKDAYS[startOfDay(date).getUTCDay()]
}

export interface ScheduledReceipt {
  expected_at: Date
  quantity: number
}

export interface ProjectionOverride {
  date_from: Date
  date_to: Date
  /** Basis points: 10000 is 1.0×. An integer column cannot hold 1.5. */
  multiplier_bps: number | null
  absolute_delta: number | null
}

export interface ProjectionDay {
  date: Date
  demand: number
  receipts: number
  /** Position at the END of the day, after receipts and demand. */
  position: number
  /** True on the first day the position sits below safety stock. */
  below_safety_stock: boolean
}

export interface ProjectionInput {
  start_date: Date
  opening_position: number
  mean_daily_demand: number
  safety_stock: number
  scheduled_receipts: ScheduledReceipt[]
  overrides: ProjectionOverride[]
  horizon_days?: number
}

export interface ProjectionResult {
  /** First day the position falls below safety stock, or null within horizon. */
  depletion_date: Date | null
  /** Days from the start to depletion; null when it never depletes. */
  days_of_cover: number | null
  timeline: ProjectionDay[]
}

/**
 * Demand for one day, with any overrides applied.
 *
 * Multiplier first, then the absolute delta — a promotion that doubles demand
 * AND adds a known bulk order is two different claims, and applying the
 * multiplier to the bulk figure would inflate a number somebody measured.
 * Floored at zero: negative demand is stock appearing from nowhere.
 */
export function demandForDay(
  date: Date,
  meanDailyDemand: number,
  overrides: ProjectionOverride[]
): number {
  const day = startOfDay(date).getTime()
  let demand = meanDailyDemand

  const applicable = overrides.filter(
    (override) =>
      startOfDay(override.date_from).getTime() <= day &&
      startOfDay(override.date_to).getTime() >= day
  )

  for (const override of applicable) {
    if (override.multiplier_bps != null) {
      demand = (demand * override.multiplier_bps) / 10_000
    }
  }
  for (const override of applicable) {
    if (override.absolute_delta != null) {
      demand += override.absolute_delta
    }
  }

  return Math.max(0, demand)
}

/**
 * Walk the position forward a day at a time until it breaches safety stock.
 *
 * Receipts land BEFORE demand within a day: goods that arrive in the morning
 * are available that afternoon. Applying demand first would show a phantom
 * stockout on every delivery day and bring forward every order date by one.
 */
export function projectDepletion(input: ProjectionInput): ProjectionResult {
  const horizon = input.horizon_days ?? DEFAULT_HORIZON_DAYS
  const start = startOfDay(input.start_date)

  // Receipts bucketed by day, so a day with two deliveries is one step.
  const receiptsByDay = new Map<number, number>()
  for (const receipt of input.scheduled_receipts) {
    const key = startOfDay(receipt.expected_at).getTime()
    receiptsByDay.set(key, (receiptsByDay.get(key) ?? 0) + receipt.quantity)
  }

  const timeline: ProjectionDay[] = []
  let position = input.opening_position
  let depletionDate: Date | null = null

  for (let offset = 0; offset < horizon; offset++) {
    const date = addDays(start, offset)
    const receipts = receiptsByDay.get(date.getTime()) ?? 0
    const demand = demandForDay(date, input.mean_daily_demand, input.overrides)

    position = position + receipts - demand
    const below = position < input.safety_stock

    timeline.push({ date, demand, receipts, position, below_safety_stock: below })

    if (below && depletionDate === null) {
      depletionDate = date
      // The walk stops at the first breach. Continuing would model a business
      // that keeps selling from an empty shelf, and every day after the first
      // is answering a question nobody asked.
      break
    }
  }

  return {
    depletion_date: depletionDate,
    days_of_cover: depletionDate ? daysBetween(start, depletionDate) : null,
    timeline,
  }
}

/**
 * Days until the vendor next accepts an order — this is `R` (§3.7).
 *
 * Returns null when the vendor has no calendar, which the caller must label
 * `order_calendar_assumed` rather than quietly treating as daily ordering. That
 * silent assumption is the under-buffer the FRD warns about.
 */
export function daysUntilNextSlot(
  from: Date,
  calendar: Weekday[] | null
): number | null {
  if (!calendar || calendar.length === 0) {
    return null
  }
  for (let offset = 0; offset <= 7; offset++) {
    if (calendar.includes(weekdayOf(addDays(from, offset)))) {
      return offset
    }
  }
  return null
}

/**
 * The last day on or before `date` that the vendor accepts orders.
 *
 * Searching backwards, never forwards: a slot after the latest safe date is
 * too late by definition, and rounding forward to it would put the order in
 * while reporting that it was on time.
 */
export function lastSlotOnOrBefore(
  date: Date,
  calendar: Weekday[] | null
): Date | null {
  if (!calendar || calendar.length === 0) {
    return null
  }
  for (let offset = 0; offset <= 7; offset++) {
    const candidate = addDays(date, -offset)
    if (calendar.includes(weekdayOf(candidate))) {
      return candidate
    }
  }
  return null
}

export interface OrderDateInput {
  depletion_date: Date | null
  lead_time_days: number
  transit_days: number
  order_calendar: Weekday[] | null
  today: Date
  mean_daily_demand: number
}

export interface OrderDateResult {
  latest_safe_order_date: Date | null
  recommended_order_date: Date | null
  /** The recommended date has already passed (PA-16). */
  is_overdue: boolean
  days_overdue: number
  /** Expected shortfall in units, so the urgency is legible in stock terms. */
  shortfall_units: number
  /** The vendor has no calendar and daily ordering was assumed (§3.7). */
  order_calendar_assumed: boolean
}

/**
 * Turn a depletion date into the day someone has to act (§4.4).
 *
 * Worked example from the spec: L = 7, T = 1, vendor orders Mon/Thu, depletion
 * on the 30th. `latest_safe = 30 − 8 = 22nd`. If the 22nd is a Wednesday, the
 * last accepting slot is Monday the 20th. The FRD's formula would say the 19th
 * — a day early, on a day the vendor does not accept orders.
 */
export function computeOrderDates(input: OrderDateInput): OrderDateResult {
  const {
    depletion_date: depletion,
    lead_time_days: lead,
    transit_days: transit,
    order_calendar: calendar,
    today,
    mean_daily_demand: mean,
  } = input

  const assumed = !calendar || calendar.length === 0

  if (!depletion) {
    return {
      latest_safe_order_date: null,
      recommended_order_date: null,
      is_overdue: false,
      days_overdue: 0,
      shortfall_units: 0,
      order_calendar_assumed: assumed,
    }
  }

  // L + T, not P. R is already in the reorder point, which decides WHETHER to
  // order; this decides WHEN, and the answer is how long goods take to arrive.
  const latestSafe = addDays(depletion, -(lead + transit))
  const recommended = assumed ? latestSafe : lastSlotOnOrBefore(latestSafe, calendar)

  const effective = recommended ?? latestSafe
  const daysOverdue = Math.max(0, daysBetween(effective, today))

  return {
    latest_safe_order_date: latestSafe,
    recommended_order_date: effective,
    is_overdue: daysOverdue > 0,
    days_overdue: daysOverdue,
    // Days late × daily demand: what the delay is expected to cost in units.
    shortfall_units: daysOverdue * mean,
    order_calendar_assumed: assumed,
  }
}
