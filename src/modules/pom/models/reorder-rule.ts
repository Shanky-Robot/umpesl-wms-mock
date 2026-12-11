import { model } from "@medusajs/framework/utils"

/**
 * Replenishment policy for one item at one location (F4.1 §3.9).
 *
 * Rules may be written against store locations, but only warehouse rules are
 * evaluated today (§4.1): a warehouse short of stock needs a purchase order, a
 * store short of stock needs an indent, and those are different documents with
 * different counterparties. Storing the store rules now means the later
 * extension does not require a migration.
 */
const ReorderRule = model.define("reorder_rule", {
  id: model.id().primaryKey(),
  inventory_item_id: model.text().searchable(),
  location_id: model.text().searchable(),

  min_quantity: model.number(),
  /** Order-up-to level: a suggestion tops the position back up to this. */
  max_quantity: model.number(),

  /**
   * A QUANTITY held back, not a duration. Withheld from cover, so an item with
   * a buffer reaches its reorder trigger earlier than one without.
   *
   * An earlier draft of the spec treated this as `safety_days`, which no field
   * ever backed — see the spec's corrections table (C-1).
   */
  safety_stock: model.number().default(0),

  /**
   * When set, OVERRIDES the days-of-cover calculation entirely (§4.1).
   *
   * This is the documented hand-off point for forecasting (NFR-4): a model
   * writes this field and nothing else in the engine changes. It also works on
   * day one, before any consumption history exists.
   */
  reorder_point: model.number().nullable(),

  /** Pins sourcing to one vendor; otherwise the preferred/cheapest mapping wins. */
  preferred_vendor_id: model.text().nullable(),

  /**
   * How often the rule is EVALUATED.
   *
   * **NOT F5.1's `R`, and deliberately not reused as it** (§3.6). `R` is the
   * wait until the vendor's next order slot, which comes from
   * `vendor.order_calendar`. Folding the run frequency into the protection
   * period would size the risk window by how often a cron job fires rather than
   * by how long the buyer must actually wait to act.
   */
  review_period_days: model.number().default(1),

  /**
   * How far BACK consumption is averaged. Deliberately separate from
   * `review_period_days` — an earlier draft used one field for both, which made
   * the default of 1 average demand over a single day (spec correction C-2).
   *
   * F5.1 reuses this as its averaging window rather than adding
   * `averaging_window_days`: a second name for one concept is the mistake C-2
   * already fixed once.
   */
  consumption_window_days: model.number().default(30),

  // ── F5.1 extensions (§3.6) — extended, not replaced (PA-26) ──────────

  /**
   * Which items this rule governs: one item, a category, or the location's
   * default. Stored as a discriminator so a location can carry a fallback
   * policy instead of needing a row per SKU — the long tail nobody classifies
   * is exactly where absent configuration turns into absent replenishment.
   */
  scope: model.enum(["item", "category", "location_default"]).default("item"),

  /**
   * `C` — how much cover to buy for the cycle ahead. Null takes the vendor's
   * order-cycle length, floored at seven days (§4.3).
   */
  target_cycle_cover_days: model.number().nullable(),

  /**
   * Minimum days of history before the computed average is trusted. Below it,
   * the suggestion carries `insufficient_history` rather than a confident
   * number derived from a fortnight of noise.
   */
  min_sample_days: model.number().default(14),

  /**
   * A hand-set reorder point that overrides the computed one entirely.
   *
   * Separate from `reorder_point` above, which F4.1 uses for the same purpose:
   * this one is explicitly a HUMAN override and is reported as such, so a
   * buyer can tell "someone decided this" from "a model wrote this" (NFR-4).
   */
  manual_rop: model.number().nullable(),

  /**
   * 0 suggest · 1 auto-draft · 2 auto-submit (PA-19), narrowing the vendor's
   * level for this item — it can never widen it.
   *
   * Null inherits the vendor's. An item-level grant that could exceed the
   * vendor's would let automation be switched on for a supplier nobody has
   * decided to trust.
   */
  autonomy_level: model.number().nullable(),

  is_active: model.boolean().default(true),
  metadata: model.json().nullable(),
}).indexes([
  {
    on: ["inventory_item_id", "location_id"],
    unique: true,
    where: "deleted_at IS NULL",
  },
  {
    // The evaluation sweep reads every active rule at a location.
    on: ["location_id", "is_active"],
    where: "deleted_at IS NULL",
  },
])

export default ReorderRule
