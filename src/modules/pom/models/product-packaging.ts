import { model } from "@medusajs/framework/utils"

/**
 * One rung of a product's packaging ladder (F6.1).
 *
 * Answers "what containers is this product sold in, in what order, and how many
 * base units does each hold". Tier 1 is always the base unit — the thing stock
 * is counted in and every factor is measured against.
 *
 * **Why the tier rank lives here rather than on `packaging_unit`.** A case is
 * tier 2 for a product also sold loose, and tier 1 for a product never sold
 * loose. A global rank would leave the second product with an empty tier 1 and
 * nothing to value its stock in.
 *
 * **Why `conversion_factor` is relative to tier 1 rather than to the tier below.**
 * A carton is 96 bottles, not "4 cases". Chained factors accumulate rounding
 * error, and worse, a later change to case size would silently redefine what a
 * carton means.
 *
 * **Immutability.** `conversion_factor` must not change once a transaction
 * references this rung — a change creates a new row and deactivates this one.
 * Enforced in the service, because a database constraint cannot see the
 * transaction tables. The structural rules (I1–I4) live in `packaging.ts` and
 * are validated on every write.
 */
const ProductPackaging = model
  .define("product_packaging", {
    id: model.id().primaryKey(),

    /**
     * Medusa `inventory_item.id` — the stock-keeping thing being packed.
     *
     * **Not `product_id`.** Every other Cortex entity — sourcing, planning, the
     * movement ledger, indent and GRN lines — keys on the inventory item,
     * because that is what is counted, moved, costed and replenished. Keying the
     * ladder to a product instead left it unjoinable to any of them: a stock
     * balance could not find its pack size without traversing variants.
     *
     * It also gives per-variant ladders for free, which is correct — a 52g pack
     * and a 200g pack of the same product genuinely have different case counts.
     */
    inventory_item_id: model.text().searchable(),
    packaging_unit_id: model.text().searchable(),

    /** 1..N. Tier 1 is the base unit; tiers are contiguous (I2). */
    tier: model.number(),

    /** Base units per pack. Always relative to tier 1, which is 1 (I1). */
    conversion_factor: model.number(),

    /** Pre-selected at order entry. At most one per product, service-enforced. */
    is_default_sales_unit: model.boolean().default(false),

    /**
     * GS1 assigns a distinct identifier to every packaging level. Unused today;
     * the column is free now and expensive to retrofit the day catalogue data
     * has to be exchanged externally.
     */
    gtin: model.text().nullable(),

    is_active: model.boolean().default(true),
    metadata: model.json().nullable(),
  })
  .indexes([
    {
      // One rung per item/unit pair — invariant I4, enforced in the database as
      // well as the service so a concurrent write cannot slip past.
      on: ["inventory_item_id", "packaging_unit_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      // Pricing and order entry both read the ladder by item, in tier order.
      on: ["inventory_item_id", "tier"],
      where: "deleted_at IS NULL",
    },
  ])

export default ProductPackaging
