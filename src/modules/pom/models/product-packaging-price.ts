import { model } from "@medusajs/framework/utils"

/**
 * The rate for one rung of a packaging ladder (F6.1).
 *
 * **One rate per tier — no quantity bands.** Ordering 100 cases costs the same
 * per case as ordering one. The volume incentive lives in the ladder instead: a
 * customer wanting a better rate buys a carton. This is the one place the model
 * departs from the system it was based on, and it was a deliberate decision.
 *
 * Adding nullable `min_quantity` / `max_quantity` later is additive and
 * non-breaking — existing rows would read as "all quantities". The door is
 * deliberately left open; do not design it shut.
 *
 * **A missing row is not a missing price.** A tier with no row here is priced at
 * `tier 1 rate x conversion_factor`. That means the catalogue can never have a
 * hole, and a rate that IS stored here is by definition a deliberate override —
 * which is why `is_derived` exists as a stored fact rather than an inference.
 *
 * Keyed on `product_packaging_id`, which already carries product, unit and tier,
 * so there is no second copy of that relationship to drift.
 */
export enum PriceBasis {
  /** Floor is landed cost plus `margin_pct`. */
  COST_PLUS_MARGIN = "cost_plus_margin",
  /** Floor is MRP less `discount_pct`. */
  MRP_LESS_DISCOUNT = "mrp_less_discount",
  /** The rate is the price; it is its own floor. */
  ABSOLUTE = "absolute",
}

const ProductPackagingPrice = model
  .define("product_packaging_price", {
    id: model.id().primaryKey(),

    product_packaging_id: model.text().searchable(),

    /** Per pack of this rung's unit. Exact — see `money.ts`. */
    rate: model.bigNumber(),
    currency: model.text().default("INR"),

    basis: model.enum(Object.values(PriceBasis)).default(PriceBasis.ABSOLUTE),

    /**
     * Used when `basis` is `cost_plus_margin`.
     *
     * `bigNumber`, not `number`, because DML maps `number` to a SQL integer and
     * a margin of 8.7% would silently become 8 — a ₹0.70 error per unit that
     * nothing would report. Percentages are financial figures and get the same
     * exactness as the rate they produce.
     */
    margin_pct: model.bigNumber().nullable(),
    /** Used when `basis` is `mrp_less_discount`. Exact, for the reason above. */
    discount_pct: model.bigNumber().nullable(),

    /**
     * False once someone typed this rate. Kept as a stored fact so reports can
     * tell a decision from arithmetic — the distinction is invisible otherwise,
     * since both produce a number.
     */
    is_derived: model.boolean().default(false),

    /** Customer group / price list scope; null applies to everyone. */
    segment_ref: model.text().nullable(),

    /**
     * Every comparable system carries date-windowed prices. Retrofitting them
     * means backfilling history nobody has.
     */
    valid_from: model.dateTime().nullable(),
    valid_to: model.dateTime().nullable(),

    metadata: model.json().nullable(),
  })
  .indexes([
    {
      // One rate per rung per segment per window. The window is not in the key —
      // overlapping windows are a service-level check, since a partial index
      // cannot express "no two rows overlap in time".
      on: ["product_packaging_id", "segment_ref"],
      where: "deleted_at IS NULL",
    },
  ])

export default ProductPackagingPrice
