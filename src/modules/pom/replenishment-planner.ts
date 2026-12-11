/**
 * One item's replenishment decision, start to finish (F5.1 §6.2) — still pure.
 *
 * **Why the planner is separate from the run.** The run does I/O: it reads
 * stock, writes suggestions, creates draft orders. The decision itself is
 * arithmetic over inputs, and keeping it here means the interesting cases —
 * sparse history, no vendor, a cap that conflicts with an MOQ — are unit tests
 * rather than database fixtures nobody maintains.
 *
 * The order below is the order the spec computes in, and it matters: demand
 * feeds safety stock, safety stock feeds the reorder point, the vendor decides
 * the lead time that sized the protection period, and the constraints act last
 * on a quantity every earlier step agreed on.
 */

import {
  isGreater,
  toMoney,
  multiplyMoney,
  subtractMoney,
  sumMoney,
  type Money,
} from "./money"
import {
  applyConstraints,
  type ConstraintResult,
} from "./replenishment-constraints"
import {
  calculateReplenishment,
  MIN_LEAD_TIME_OBSERVATIONS,
} from "./replenishment-calculation"
import {
  computeOrderDates,
  daysUntilNextSlot,
  projectDepletion,
  type ProjectionOverride,
  type ScheduledReceipt,
  type Weekday,
} from "./replenishment-projection"
import {
  effectiveLeadTime,
  isLeadTimeProven,
  selectVendor,
  type SourcingCandidate,
} from "./vendor-selection"

/** Bumped when the FORMULA changes, not when the code does. */
export const ENGINE_VERSION = "f5.1-phase2-1"

/**
 * Lead-time spread assumed when too few deliveries have been measured.
 *
 * Deliberately pessimistic: a vendor with no history is not a vendor with
 * perfect reliability, and assuming zero variance is how an engine carries no
 * buffer for exactly the suppliers it knows least about.
 */
export const UNPROVEN_LEAD_TIME_STDDEV_DAYS = 2

export type PlanStatus =
  | "ok"
  | "exception"
  | "no_vendor"
  | "insufficient_history"
  | "no_demand"
  | "not_required"

export interface PlanDemand {
  mean_daily_units: number
  std_dev_daily_units: number
  sample_days: number
  source: string
  is_reliable: boolean
}

export interface PlanRule {
  /** Whole percentage points; 95 means 95%. */
  service_level_percent: number
  min_sample_days: number
  /** Null takes the vendor's order cycle, floored at seven days. */
  target_cycle_cover_days: number | null
  /** A human-set reorder point that overrides the computed one. */
  manual_rop: number | null
  /** A CEILING on the computed target, never the target itself. */
  max_quantity: number | null
  transit_days: number
}

export interface PlanItemProfile {
  shelf_life_cap: number | null
  capacity_cap: number | null
  case_pack_size: number | null
  order_multiple: number | null
}

export interface PlanInput {
  inventory_item_id: string
  location_id: string
  today: Date
  demand: PlanDemand
  position: {
    on_hand: number
    reserved: number
    on_order: number
    committed: number
  }
  rule: PlanRule
  profile: PlanItemProfile
  /** Every mapping for this item; the ladder picks among them. */
  candidates: SourcingCandidate[]
  /** Weekdays the chosen vendor accepts orders, or null. */
  vendor_order_calendar: Weekday[] | null
  vendor_fill_rate_bps: number | null
  vendor_min_order_value: number | null
  /**
   * Terms per vendor, consulted once the ladder has actually chosen one.
   *
   * The flat fields above are only correct when there is one candidate. With
   * several, the caller cannot know whose calendar to pass until selection has
   * run — and using the wrong vendor's order days would compute `R` against a
   * supplier we are not buying from, quietly mis-sizing the protection period.
   * When supplied, the chosen vendor's entry wins.
   */
  vendor_terms_by_id?: Map<
    string,
    {
      order_calendar: Weekday[] | null
      fill_rate_bps: number | null
      min_order_value: number | null
    }
  >
  scheduled_receipts: ScheduledReceipt[]
  demand_overrides: ProjectionOverride[]
  /** Units this line may still buy under the run's budget. */
  budget_cap_units: number | null
}

export interface SuggestionPlan {
  inventory_item_id: string
  location_id: string
  status: PlanStatus
  should_order: boolean

  /**
   * The four terms behind the position, carried through rather than collapsed.
   *
   * "Why is the position 40 when there are 300 on the shelf?" is answered by
   * `committed`, and a suggestion that reports only the total cannot answer it.
   */
  on_hand: number
  reserved: number
  on_order: number
  committed: number
  inventory_position: number
  mean_daily_demand: number
  demand_stddev: number
  demand_source: string
  sample_days: number

  lead_time_days: number
  review_period_days: number
  transit_days: number
  protection_period_days: number
  safety_stock: number
  reorder_point: number
  cycle_cover_days: number
  order_up_to: number
  raw_quantity: number
  final_quantity: number | null

  projected_depletion_date: Date | null
  latest_safe_order_date: Date | null
  recommended_order_date: Date | null
  is_overdue: boolean
  days_overdue: number
  /** Days of cover remaining — the priority key when budget is short. */
  days_of_cover: number | null

  vendor_id: string | null
  vendor_deciding_step: string | null
  /** Exact decimal string — see money.ts. */
  unit_price: Money | null

  constraint_trail: ConstraintResult["steps"]
  exception_codes: string[]
  requires_human_decision: boolean
  decision_basis: Record<string, unknown>
}

/** A plan that stops early, with the terms it did manage to establish. */
function haltedPlan(
  input: PlanInput,
  status: PlanStatus,
  position: number,
  exceptions: string[]
): SuggestionPlan {
  return {
    inventory_item_id: input.inventory_item_id,
    location_id: input.location_id,
    status,
    should_order: false,
    on_hand: input.position.on_hand,
    reserved: input.position.reserved,
    on_order: input.position.on_order,
    committed: input.position.committed,
    inventory_position: position,
    mean_daily_demand: input.demand.mean_daily_units,
    demand_stddev: input.demand.std_dev_daily_units,
    demand_source: input.demand.source,
    sample_days: input.demand.sample_days,
    lead_time_days: 0,
    review_period_days: 0,
    transit_days: input.rule.transit_days,
    protection_period_days: 0,
    safety_stock: 0,
    reorder_point: 0,
    cycle_cover_days: 0,
    order_up_to: 0,
    raw_quantity: 0,
    final_quantity: null,
    projected_depletion_date: null,
    latest_safe_order_date: null,
    recommended_order_date: null,
    is_overdue: false,
    days_overdue: 0,
    days_of_cover: null,
    vendor_id: null,
    vendor_deciding_step: null,
    unit_price: null,
    constraint_trail: [],
    exception_codes: exceptions,
    requires_human_decision: false,
    decision_basis: { halted_at: status },
  }
}

/**
 * Decide what to do about one item at one location.
 *
 * Halts early in three cases, each reported rather than papered over. No
 * vendor means the item cannot be bought however short it is — silently
 * skipping it is how something stays out of stock for a month with nobody
 * seeing a reason. Sparse history means the average is noise, and PA-4 is
 * explicit that the engine falls back rather than trusting it. No demand means
 * there is nothing to replenish toward.
 */
export function planReplenishment(input: PlanInput): SuggestionPlan {
  const position =
    input.position.on_hand -
    input.position.reserved +
    input.position.on_order -
    input.position.committed

  const selection = selectVendor(input.candidates, input.today)

  if (!selection.chosen) {
    return haltedPlan(input, "no_vendor", position, ["no_vendor"])
  }
  if (input.demand.mean_daily_units <= 0) {
    return haltedPlan(input, "no_demand", position, ["no_demand"])
  }
  if (
    !input.demand.is_reliable ||
    input.demand.sample_days < input.rule.min_sample_days
  ) {
    return haltedPlan(input, "insufficient_history", position, [
      "insufficient_history",
    ])
  }

  const vendor = selection.chosen
  const leadTime = effectiveLeadTime(vendor)
  const proven = isLeadTimeProven(vendor, MIN_LEAD_TIME_OBSERVATIONS)

  // Now that a vendor is chosen, take THEIR terms.
  const chosenTerms = input.vendor_terms_by_id?.get(vendor.vendor_id)
  const orderCalendar = chosenTerms
    ? chosenTerms.order_calendar
    : input.vendor_order_calendar
  const fillRateBps = chosenTerms
    ? chosenTerms.fill_rate_bps
    : input.vendor_fill_rate_bps
  const minOrderValue = chosenTerms
    ? chosenTerms.min_order_value
    : input.vendor_min_order_value

  // `R` is the wait until the vendor next accepts an order — NOT the run
  // frequency. A vendor with no calendar has no slot to wait for, so the
  // suggestion carries `order_calendar_assumed` rather than a silent zero.
  const slotWait = daysUntilNextSlot(input.today, orderCalendar)
  const reviewPeriod = slotWait ?? 0

  const calculation = calculateReplenishment({
    lead_time_days: leadTime,
    review_period_days: reviewPeriod,
    transit_days: input.rule.transit_days,
    on_hand: input.position.on_hand,
    reserved: input.position.reserved,
    on_order: input.position.on_order,
    committed: input.position.committed,
    mean_daily_demand: input.demand.mean_daily_units,
    demand_stddev: input.demand.std_dev_daily_units,
    lead_time_stddev_days: proven
      ? (vendor.lead_time_stddev_days ?? 0)
      : UNPROVEN_LEAD_TIME_STDDEV_DAYS,
    service_level_percent: input.rule.service_level_percent,
    max_quantity: input.rule.max_quantity,
    vendor_order_cycle_days: input.rule.target_cycle_cover_days,
    lead_time_observation_count: vendor.lead_time_observation_count,
  })

  // A human-set reorder point overrides the computed one entirely (NFR-4), but
  // only the TRIGGER — the quantity still comes from the formula, or a manual
  // trigger would have no target to order toward.
  const reorderPointUsed = input.rule.manual_rop ?? calculation.reorder_point
  const shouldOrder = position < reorderPointUsed

  const projection = projectDepletion({
    start_date: input.today,
    opening_position: position,
    mean_daily_demand: input.demand.mean_daily_units,
    safety_stock: calculation.safety_stock,
    scheduled_receipts: input.scheduled_receipts,
    overrides: input.demand_overrides,
  })

  const dates = computeOrderDates({
    depletion_date: projection.depletion_date,
    lead_time_days: leadTime,
    transit_days: input.rule.transit_days,
    order_calendar: orderCalendar,
    today: input.today,
    mean_daily_demand: input.demand.mean_daily_units,
  })

  const exceptions = [...calculation.exceptions]
  if (dates.order_calendar_assumed) {
    exceptions.push("order_calendar_assumed")
  }

  // Nothing to buy: the constraints are not run at all, because MOQ against a
  // zero quantity would manufacture an order for an item that does not need one.
  if (!shouldOrder) {
    return {
      ...haltedPlan(input, "not_required", position, exceptions),
      lead_time_days: leadTime,
      review_period_days: reviewPeriod,
      protection_period_days: calculation.protection_period_days,
      safety_stock: calculation.safety_stock,
      reorder_point: reorderPointUsed,
      cycle_cover_days: calculation.cycle_cover_days,
      order_up_to: calculation.order_up_to,
      projected_depletion_date: projection.depletion_date,
      latest_safe_order_date: dates.latest_safe_order_date,
      recommended_order_date: dates.recommended_order_date,
      days_of_cover: projection.days_of_cover,
      vendor_id: vendor.vendor_id,
      vendor_deciding_step: selection.deciding_step,
      unit_price: vendor.unit_price,
      decision_basis: { halted_at: "not_required", position, reorderPointUsed },
    }
  }

  const constraints = applyConstraints({
    raw_quantity: calculation.raw_quantity,
    fill_rate_bps: fillRateBps,
    shelf_life_cap: input.profile.shelf_life_cap,
    capacity_cap: input.profile.capacity_cap,
    order_multiple: vendor.order_multiple ?? input.profile.order_multiple,
    case_pack_size: vendor.case_pack_size ?? input.profile.case_pack_size,
    min_order_quantity: vendor.min_order_quantity,
    unit_price: vendor.unit_price,
    min_order_value: minOrderValue == null ? null : toMoney(minOrderValue),
    budget_cap_units: input.budget_cap_units,
  })

  const allExceptions = [...exceptions, ...constraints.exceptions]

  return {
    inventory_item_id: input.inventory_item_id,
    location_id: input.location_id,
    status: constraints.requires_human_decision ? "exception" : "ok",
    should_order: true,

    on_hand: input.position.on_hand,
    reserved: input.position.reserved,
    on_order: input.position.on_order,
    committed: input.position.committed,
    inventory_position: position,
    mean_daily_demand: input.demand.mean_daily_units,
    demand_stddev: input.demand.std_dev_daily_units,
    demand_source: input.demand.source,
    sample_days: input.demand.sample_days,

    lead_time_days: leadTime,
    review_period_days: reviewPeriod,
    transit_days: input.rule.transit_days,
    protection_period_days: calculation.protection_period_days,
    safety_stock: calculation.safety_stock,
    reorder_point: reorderPointUsed,
    cycle_cover_days: calculation.cycle_cover_days,
    order_up_to: calculation.order_up_to,
    raw_quantity: calculation.raw_quantity,
    final_quantity: constraints.final_quantity,

    projected_depletion_date: projection.depletion_date,
    latest_safe_order_date: dates.latest_safe_order_date,
    recommended_order_date: dates.recommended_order_date,
    is_overdue: dates.is_overdue,
    days_overdue: dates.days_overdue,
    days_of_cover: projection.days_of_cover,

    vendor_id: vendor.vendor_id,
    vendor_deciding_step: selection.deciding_step,
    unit_price: vendor.unit_price,

    constraint_trail: constraints.steps,
    exception_codes: allExceptions,
    requires_human_decision: constraints.requires_human_decision,
    decision_basis: {
      engine_version: ENGINE_VERSION,
      manual_rop_used: input.rule.manual_rop != null,
      lead_time_proven: proven,
      vendor_deciding_step: selection.deciding_step,
      vendors_excluded: selection.excluded.map((exclusion) => ({
        vendor_id: exclusion.candidate.vendor_id,
        reason: exclusion.reason,
      })),
      capped_quantity: constraints.capped_quantity,
      raised_quantity: constraints.raised_quantity,
    },
  }
}

export interface BudgetAllocation {
  plans: SuggestionPlan[]
  /** Lines trimmed or dropped to fit, in the order they were sacrificed. */
  trimmed: { inventory_item_id: string; from: number; to: number }[]
  /** Exact decimal string — a budget compared in floats can be off by a paisa. */
  total_value: Money
}

/**
 * Fit a run's orders inside a budget, sacrificing the least urgent first (EC-13).
 *
 * **Priority is days of cover, descending.** The line with the most cover left
 * is the one that can most afford to wait, and an item with no projected
 * depletion at all can wait indefinitely. Ordering by value or by quantity
 * would sacrifice whatever happens to be expensive, which is unrelated to what
 * runs out first.
 *
 * Lines are dropped whole rather than part-filled once the remaining budget
 * falls below what a line needs: a partial order that misses the vendor's MOQ
 * gets rejected, so half an order is often worth nothing at all.
 */
export function allocateBudget(
  plans: SuggestionPlan[],
  budgetValue: number | null
): BudgetAllocation {
  const orderable = plans.filter(
    (plan) => plan.should_order && (plan.final_quantity ?? 0) > 0
  )

  // Exact money throughout: a budget compared in floats can reject a basket
  // that is actually within it by a fraction of a paisa, or admit one that is
  // not — and either way the run has no way to explain itself.
  const valueOf = (plan: SuggestionPlan): Money =>
    multiplyMoney(plan.unit_price, plan.final_quantity ?? 0)

  const totalValue = sumMoney(orderable.map(valueOf))

  if (budgetValue === null || !isGreater(totalValue, budgetValue)) {
    return { plans, trimmed: [], total_value: totalValue }
  }

  // Most cover first — the lines that can best afford to wait are sacrificed
  // first. `null` cover means nothing is projected to run out, so it goes to
  // the very front of the sacrifice queue.
  const sacrificeOrder = [...orderable].sort((a, b) => {
    const left = a.days_of_cover ?? Number.POSITIVE_INFINITY
    const right = b.days_of_cover ?? Number.POSITIVE_INFINITY
    return right - left
  })

  const trimmed: BudgetAllocation["trimmed"] = []
  const dropped = new Set<string>()
  let running: Money = totalValue

  for (const plan of sacrificeOrder) {
    if (!isGreater(running, budgetValue)) {
      break
    }
    running = subtractMoney(running, valueOf(plan))
    dropped.add(plan.inventory_item_id)
    trimmed.push({
      inventory_item_id: plan.inventory_item_id,
      from: plan.final_quantity ?? 0,
      to: 0,
    })
  }

  return {
    plans: plans.map((plan) =>
      dropped.has(plan.inventory_item_id)
        ? {
            ...plan,
            final_quantity: 0,
            should_order: false,
            exception_codes: [...plan.exception_codes, "budget_trimmed"],
          }
        : plan
    ),
    trimmed,
    total_value: running,
  }
}
