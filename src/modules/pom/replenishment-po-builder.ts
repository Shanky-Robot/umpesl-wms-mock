/**
 * Turn replenishment suggestions into draft purchase orders, and explain them
 * in words a buyer can check (F5.1 FR-28).
 *
 * **Why the justification is code and not a UI string.** The number and the
 * reason must come from the same place. If a screen composes its own sentence
 * from the fields it happens to have, the two drift the first time the formula
 * changes, and a confident explanation of a stale number is worse than no
 * explanation at all.
 *
 * **Why orders are grouped by vendor.** Minimum order value is assessed per
 * basket, not per line (PA-18), and one purchase order per item would fail that
 * threshold on nearly everything while burying the vendor in paperwork.
 */

import { multiplyMoney, sumMoney, toMoney, type Money } from "./money"
import type { SuggestionPlan } from "./replenishment-planner"

/**
 * How much history the manual trigger averages over.
 *
 * Static for now, deliberately. Making it per-rule is the right end state, but
 * a single documented number is honest about what the engine actually did —
 * whereas a mix of windows across items produces suggestions nobody can compare.
 * A longer window is steadier and slower to react; a shorter one is the reverse.
 */
export const MANUAL_RUN_HISTORY_DAYS = 90

export interface DraftOrderLine {
  inventory_item_id: string
  item_label: string
  quantity: number
  /** Exact decimal, as a string — see `money.ts` for why never a number. */
  unit_price: Money
  line_value: Money
  /**
   * Two or three words each, for scanning a table.
   *
   * The full sentence below is for the person who stops and asks; these are for
   * the buyer working through forty lines who needs to know which ones are
   * unusual. Feedback on the first version was blunt about this: people do not
   * read paragraphs in a queue.
   */
  reason_chips: string[]
  justification: string
}

export interface DraftOrder {
  vendor_id: string
  vendor_name: string
  lines: DraftOrderLine[]
  total_value: Money
  /** The earliest date any line on this basket needed ordering. */
  order_by: Date | null
  /** Basket-level notes: minimum order value, overdue lines, exceptions. */
  notes: string[]
}

const round = (value: number): number => Math.round(value)

/** `1 day` / `7 days`. The sentence is read by people, so it should read. */
const days = (count: number): string =>
  `${round(count)} ${round(count) === 1 ? "day" : "days"}`

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]

/**
 * `5 Sep 2026`, spelled out rather than delegated to `toLocaleDateString`.
 *
 * The locale version renders September as "Sept" under some ICU builds and
 * "Sep" under others, so the sentence a buyer reads would depend on which Node
 * the server happens to run. UTC for the same reason the projection uses it:
 * the date is a day, and the server's timezone must not shift it.
 */
const formatDate = (date: Date | null): string =>
  date
    ? `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
    : "—"

/**
 * One line's reason, in plain English.
 *
 * Written for someone who does not know the formula: it states what is held,
 * what the trigger was, how fast the item sells, and when it runs out. Every
 * number in the sentence is one the reader can find on the screen and check.
 */
export function explainSuggestion(
  plan: SuggestionPlan,
  itemLabel: string,
  historyDays: number = MANUAL_RUN_HISTORY_DAYS
): string {
  if (plan.status === "no_vendor") {
    return `${itemLabel} cannot be ordered — no supplier is mapped to it, so nothing was raised however low the stock is.`
  }
  if (plan.status === "no_demand") {
    return `${itemLabel} has not moved in the last ${historyDays} days, so there is nothing to replenish toward.`
  }
  if (plan.status === "insufficient_history") {
    return `${itemLabel} has only ${days(plan.sample_days)} of usable history — too little to trust an average, so no order was raised.`
  }
  if (plan.status === "not_required") {
    return `${itemLabel} is not due: ${round(plan.inventory_position)} in stock against a reorder point of ${round(plan.reorder_point)}.`
  }

  const rate = plan.mean_daily_demand
  const sentences: string[] = []

  sentences.push(
    `${itemLabel} is down to ${round(plan.inventory_position)} units against a reorder point of ${round(plan.reorder_point)}, so it needs ordering now.`
  )

  sentences.push(
    `It sells about ${rate.toFixed(1)} a day based on the last ${historyDays} days, and the supplier takes ${days(plan.lead_time_days)} to deliver.`
  )

  if (plan.projected_depletion_date) {
    sentences.push(
      `At that rate stock runs low around ${formatDate(plan.projected_depletion_date)}.`
    )
  }

  sentences.push(
    `Ordering ${round(plan.final_quantity ?? 0)} brings the position up to about ${round(plan.order_up_to)}, which covers the wait plus ${days(plan.cycle_cover_days)} until the next order.`
  )

  // Only mention constraints that actually moved the number — listing the ones
  // that did nothing turns the explanation into noise.
  const changed = plan.constraint_trail.filter((step) => step.after !== step.before)
  if (changed.length > 0) {
    sentences.push(
      `Adjusted along the way: ${changed
        .map((step) => `${round(step.before)} → ${round(step.after)} (${step.why.toLowerCase()})`)
        .join("; ")}.`
    )
  }

  if (plan.is_overdue) {
    sentences.push(
      `This is ${days(plan.days_overdue)} late — it should have been ordered by ${formatDate(plan.recommended_order_date)}.`
    )
  }

  if (plan.exception_codes.includes("lead_time_unproven")) {
    sentences.push(
      `The supplier's delivery times have not been measured enough times yet, so the buffer is deliberately cautious.`
    )
  }

  return sentences.join(" ")
}

/**
 * The two or three words a buyer needs to triage a line at a glance.
 *
 * Ordered by urgency, not by the pipeline: `overdue` first because it is the
 * only one that is already a problem, then anything that changed the quantity,
 * then anything that qualifies how much to trust the number. A line with no
 * chips is unremarkable, which is itself useful information in a long list.
 */
export function reasonChips(plan: SuggestionPlan): string[] {
  const chips: string[] = []

  if (plan.is_overdue) {
    chips.push(`overdue ${plan.days_overdue}d`)
  }

  const raisedByMoq = plan.constraint_trail.find(
    (step) => step.step === "moq" && step.after > step.before
  )
  if (raisedByMoq) {
    chips.push("raised to MOQ")
  }

  const rounded = plan.constraint_trail.find(
    (step) => step.step === "rounding" && step.after !== step.before
  )
  if (rounded) {
    chips.push("rounded up")
  }

  if (plan.constraint_trail.some((step) => step.step === "budget" && step.after < step.before)) {
    chips.push("budget trimmed")
  }
  if (plan.exception_codes.includes("below_min_order_value")) {
    chips.push("under min order")
  }
  if (plan.exception_codes.includes("lead_time_unproven")) {
    chips.push("lead time unproven")
  }

  return chips
}

/**
 * Group orderable suggestions into one draft order per vendor.
 *
 * Lines needing a human decision are excluded rather than quietly ordered at
 * the capped quantity: step 7 of the constraint pipeline found a conflict it
 * refused to resolve, and raising an order anyway would resolve it by accident.
 */
export function buildDraftOrders(
  plans: SuggestionPlan[],
  labels: Map<string, string>,
  historyDays: number = MANUAL_RUN_HISTORY_DAYS
): { orders: DraftOrder[]; skipped: { plan: SuggestionPlan; reason: string }[] } {
  const orders = new Map<string, DraftOrder>()
  const skipped: { plan: SuggestionPlan; reason: string }[] = []

  for (const plan of plans) {
    const label = labels.get(plan.inventory_item_id) ?? plan.inventory_item_id

    if (plan.requires_human_decision) {
      skipped.push({
        plan,
        reason: `${label}: rounding or the supplier's minimum pushed the quantity past a cap. A person has to choose — no order raised.`,
      })
      continue
    }
    if (!plan.should_order || !plan.final_quantity || plan.final_quantity <= 0) {
      continue
    }
    if (!plan.vendor_id) {
      skipped.push({ plan, reason: `${label}: no supplier mapped.` })
      continue
    }

    const existing = orders.get(plan.vendor_id) ?? {
      vendor_id: plan.vendor_id,
      vendor_name: plan.vendor_id,
      lines: [],
      total_value: "0",
      order_by: null,
      notes: [],
    }

    // Exact throughout. The quantity is rounded first so the line value is the
    // price of what is actually ordered, not of a fractional quantity nobody
    // can buy.
    const quantity = round(plan.final_quantity)
    const unitPrice = toMoney(plan.unit_price)
    const lineValue = multiplyMoney(unitPrice, quantity)

    existing.lines.push({
      inventory_item_id: plan.inventory_item_id,
      item_label: label,
      quantity,
      unit_price: unitPrice,
      line_value: lineValue,
      reason_chips: reasonChips(plan),
      justification: explainSuggestion(plan, label, historyDays),
    })
    existing.total_value = sumMoney([existing.total_value, lineValue])

    // The basket must go out by the EARLIEST date any line needs, or the most
    // urgent item arrives late while the order itself looks on time.
    if (
      plan.recommended_order_date &&
      (existing.order_by === null ||
        plan.recommended_order_date < existing.order_by)
    ) {
      existing.order_by = plan.recommended_order_date
    }

    if (plan.is_overdue) {
      existing.notes.push(`${label} is ${days(plan.days_overdue)} overdue`)
    }

    orders.set(plan.vendor_id, existing)
  }

  return { orders: [...orders.values()], skipped }
}

/** One sentence summarising a whole basket, for the list in the dialog. */
export function explainOrder(order: DraftOrder): string {
  const itemCount = order.lines.length
  const unitCount = order.lines.reduce((sum, line) => sum + line.quantity, 0)

  return (
    `${itemCount} item${itemCount === 1 ? "" : "s"}, ${unitCount} units in total` +
    (order.order_by ? `, to be placed by ${formatDate(order.order_by)}` : "") +
    (order.notes.length > 0 ? ` — ${order.notes.join("; ")}` : "")
  )
}
