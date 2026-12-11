import { model } from "@medusajs/framework/utils"

/**
 * One measured vendor lead time: PO submitted → goods received (F5.1 §3.8).
 *
 * **This is history that cannot be reconstructed later.** A vendor's lead-time
 * spread is only knowable by watching orders arrive, and every order that ships
 * without an observation is a data point gone for good. That is why capture
 * lands in Phase 0, before any engine consumes it — the same argument that made
 * the stock ledger the first thing built in F4.1.
 *
 * The spread matters more than the mean (F5.1 §3): a vendor averaging 7 days but
 * ranging 5–14 will stock you out repeatedly if you buffer for 7. Safety stock is
 * derived from the standard deviation of these observations.
 *
 * Derived data, rebuildable from purchase orders and deliveries — so unlike
 * `stock_movement` it carries no append-only trigger. The audit argument that
 * justifies immutability there does not apply to a measurement you can recompute.
 */
const VendorLeadTimeObservation = model.define(
  "vendor_lead_time_observation",
  {
    id: model.id().primaryKey(),
    vendor_id: model.text().searchable(),
    inventory_item_id: model.text().searchable(),
    purchase_order_id: model.text().searchable(),

    submitted_at: model.dateTime(),
    /** First goods against this line — what the buyer actually waited for. */
    first_receipt_at: model.dateTime(),
    /** Set when the line is fully satisfied; null while instalments continue. */
    full_receipt_at: model.dateTime().nullable(),

    /** Submitted → first receipt, in days. The measured L. */
    lead_time_days: model.number(),

    /**
     * Whether the first receipt completed the line. A partial first delivery is
     * a different fact from a complete one, and averaging them together would
     * flatter a vendor who habitually ships half an order on time.
     */
    was_complete: model.boolean().default(false),

    /** Manually raised orders teach the engine too (FR-45). */
    po_origin: model.text().default("manual"),
  }
).indexes([
  {
    // The safety-stock derivation reads every observation for a vendor-item.
    on: ["vendor_id", "inventory_item_id", "created_at"],
    where: "deleted_at IS NULL",
  },
])

export default VendorLeadTimeObservation
