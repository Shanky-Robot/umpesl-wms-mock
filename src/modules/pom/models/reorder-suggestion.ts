import { model } from "@medusajs/framework/utils"

/**
 * One item's replenishment decision, kept (F5.1 §3.9, FR-39).
 *
 * **Persisting is the point.** Today suggestions are computed on request and
 * discarded, which means they silently change between one person looking and
 * the next: stock moves, a delivery lands, a lead time is re-measured. A buyer
 * asked why they approved 480 units last Tuesday needs last Tuesday's numbers,
 * not today's recomputation of the same rule.
 *
 * **Every intermediate is a column, not a summary.** A suggestion showing only
 * a quantity cannot be checked by whoever approves it, and an unauditable
 * number gets rubber-stamped or overridden wholesale — both of which defeat the
 * engine. The fields below are the same terms the calculation names, in the
 * same order it computes them.
 */

export const SuggestionStatus = {
  /** Ordering is recommended and every constraint was satisfied. */
  OK: "ok",
  /** A constraint conflict needs a human decision (PA-13). */
  EXCEPTION: "exception",
  /** Below the reorder point but nothing can be sourced. */
  NO_VENDOR: "no_vendor",
  /** Not enough consumption history to trust the average. */
  INSUFFICIENT_HISTORY: "insufficient_history",
  /** No measurable demand in the window. */
  NO_DEMAND: "no_demand",
  /** Evaluated and found not to need ordering. */
  NOT_REQUIRED: "not_required",
} as const

export const SuggestionOutcome = {
  /** Awaiting a human. */
  PENDING: "pending",
  /** A draft purchase order was created from it (autonomy level 1). */
  DRAFTED: "drafted",
  /** Submitted to the vendor without review (autonomy level 2). */
  SUBMITTED: "submitted",
  DISMISSED: "dismissed",
  /** A later run replaced it. Kept, never deleted — see the class docblock. */
  SUPERSEDED: "superseded",
} as const

const ReorderSuggestion = model.define("reorder_suggestion", {
  id: model.id().primaryKey(),
  /** Every suggestion belongs to exactly one run. */
  run_id: model.text().searchable(),

  inventory_item_id: model.text().searchable(),
  location_id: model.text().searchable(),

  status: model.enum(Object.values(SuggestionStatus)),
  outcome: model
    .enum(Object.values(SuggestionOutcome))
    .default(SuggestionOutcome.PENDING),

  // ── Position (§4.1) ──────────────────────────────────────────────────
  on_hand: model.number(),
  reserved: model.number(),
  on_order: model.number(),
  committed: model.number(),
  inventory_position: model.number(),

  // ── Demand (§3.3) ────────────────────────────────────────────────────
  /**
   * Mean daily demand in THOUSANDTHS of a unit.
   *
   * `model.number()` maps to an integer column, and a rate of 0.4/day would
   * truncate to zero — producing a reorder point of nothing for exactly the
   * slow-moving long tail this engine exists to keep on the shelf.
   */
  mean_daily_demand_milli: model.number(),
  demand_stddev_milli: model.number().default(0),
  /** Which demand source was used, and how much history backed it. */
  demand_source: model.text(),
  sample_days: model.number(),

  // ── Protection and safety stock (§4.2) ───────────────────────────────
  lead_time_days: model.number(),
  /** `R` — days to the vendor's next accepting slot, not the run frequency. */
  review_period_days: model.number(),
  transit_days: model.number().default(0),
  protection_period_days: model.number(),
  service_level_percent: model.number(),
  safety_stock: model.number(),
  reorder_point: model.number(),

  // ── Target and quantity (§4.3) ───────────────────────────────────────
  cycle_cover_days: model.number(),
  /** `S`, the computed target — `max_quantity` only caps this. */
  order_up_to: model.number(),
  raw_quantity: model.number(),
  /** After the constraint pipeline. Null when nothing should be ordered. */
  final_quantity: model.number().nullable(),

  // ── Dates (§4.4) ─────────────────────────────────────────────────────
  projected_depletion_date: model.dateTime().nullable(),
  latest_safe_order_date: model.dateTime().nullable(),
  recommended_order_date: model.dateTime().nullable(),
  is_overdue: model.boolean().default(false),
  days_overdue: model.number().default(0),

  // ── Sourcing (PA-17) ─────────────────────────────────────────────────
  vendor_id: model.text().nullable(),
  /** Which rung of the ladder chose the vendor, for the "Why?" panel. */
  vendor_deciding_step: model.text().nullable(),
  unit_price: model.bigNumber().nullable(),

  // ── The account of itself ────────────────────────────────────────────
  /** Ordered before/after/why per constraint step (FR-19). */
  constraint_trail: model.json().nullable(),
  /** `["lead_time_unproven", "moq_exceeds_shelf_life"]` etc. */
  exception_codes: model.json().nullable(),
  /**
   * Inputs that are not columns — the rule id, the vendor candidates
   * considered and rejected, which override applied. Enough to reproduce the
   * decision without re-reading tables that have since moved.
   */
  decision_basis: model.json().nullable(),

  /** Set when a run drafts or submits an order from this suggestion. */
  purchase_order_id: model.text().nullable(),

  metadata: model.json().nullable(),
}).indexes([
  {
    // Every read of a run's results goes through this. Without it, opening one
    // run's suggestions scans every suggestion ever written, and the table only
    // grows — it is never pruned, because keeping them is the point.
    on: ["run_id"],
    where: "deleted_at IS NULL",
  },
  {
    // "What has this engine said about this item over time?" — the history view
    // behind a buyer disputing a number.
    on: ["inventory_item_id", "location_id"],
    where: "deleted_at IS NULL",
  },
  {
    // The working queue: what still needs a human at this location.
    on: ["location_id", "outcome"],
    where: "deleted_at IS NULL",
  },
])

export default ReorderSuggestion
