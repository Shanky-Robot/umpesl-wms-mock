import { model } from "@medusajs/framework/utils"

/**
 * Item ↔ vendor sourcing (F4.1 §3.2).
 *
 * Answers "which vendor supplies this item, on what terms" — the mapping the
 * reorder engine reads to decide who to buy from and how long delivery takes.
 *
 * `lead_time_days` is nullable here and falls back to the vendor default: one
 * vendor rarely delivers every item on the same schedule, so the item-level
 * value is the meaningful one where it is known.
 */
const VendorItem = model.define("vendor_item", {
  id: model.id().primaryKey(),
  vendor_id: model.text().searchable(),
  /** Medusa `inventory_item.id` — the stock-tracked item. */
  inventory_item_id: model.text().searchable(),
  vendor_sku: model.text().nullable(),

  // ── Commercial terms (cost-sensitive — see the field policy, SC-2) ──
  unit_price: model.bigNumber(),
  currency: model.text().default("INR"),

  /** Overrides `vendor.lead_time_days` when set (FR-6). */
  lead_time_days: model.number().nullable(),
  /** Vendor will not accept an order below this (FR-5). */
  min_order_quantity: model.number().default(1),
  /** Orders must be a whole multiple of this — e.g. cases of 24 (FR-5). */
  order_multiple: model.number().default(1),

  /**
   * Default source for an automated suggestion. At most one per item — enforced
   * in the service (FR-7, EC-7), since a partial unique index on a soft-deleted
   * table is easy to get subtly wrong.
   */
  /** Units per case. Rounding happens up to this, then optionally to a pallet. */
  case_pack_size: model.number().nullable(),
  pallet_size: model.number().nullable(),

  /**
   * Tie-break for vendor selection, below `is_preferred` and reliability
   * (PA-17). Lower ranks first.
   */
  priority_rank: model.number().nullable(),

  /** Contract this price is drawn from; expiry excludes the vendor (PA-17). */
  contract_id: model.text().nullable(),

  is_preferred: model.boolean().default(false),
  is_active: model.boolean().default(true),
  metadata: model.json().nullable(),
}).indexes([
  {
    // One mapping per vendor/item pair. Scoped to live rows so a soft-deleted
    // mapping does not block re-adding the same vendor later.
    on: ["vendor_id", "inventory_item_id"],
    unique: true,
    where: "deleted_at IS NULL",
  },
  {
    // The reorder engine looks up sourcing by item on every evaluation.
    on: ["inventory_item_id"],
    where: "deleted_at IS NULL",
  },
])

export default VendorItem
