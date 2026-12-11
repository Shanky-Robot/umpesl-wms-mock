import { model } from "@medusajs/framework/utils"

export const QualityCheckStatus = {
  PENDING: "pending",
  PASSED: "passed",
  FAILED: "failed",
  WAIVED: "waived",
} as const

const PurchaseOrderDelivery = model.define("purchase_order_delivery", {
  id: model.id().primaryKey(),
  purchase_order_id: model.text().searchable(),
  line_item_id: model.text().searchable(),
  delivery_date: model.dateTime(),
  quantity_delivered: model.number(),
  received_by: model.text(),
  delivery_note_number: model.text().nullable(),
  quality_check_status: model
    .enum(Object.values(QualityCheckStatus))
    .default(QualityCheckStatus.PENDING),
  quality_check_notes: model.text().nullable(),

  // ── F5.1 §3.1 ──────────────────────────────────────────────────────────────

  /** Received but not sellable. Never posts to the ledger. */
  quantity_rejected: model.number().default(0),
  /** Required when `quantity_rejected > 0`. */
  rejection_reason: model.text().nullable(),

  batch_no: model.text().nullable(),
  /** Makes the shelf-life cap real rather than estimated from a shelf life. */
  expiry_date: model.dateTime().nullable(),
  /** Confidential (SC-2). */
  unit_cost: model.bigNumber().nullable(),

  /**
   * Whether this receipt reached the stock ledger.
   *
   * False where the PO predates F5.1 and carries no destination location or
   * inventory item — the goods arrived, but the system cannot say what or
   * where. Recording it makes "is my warehouse position complete?" a query
   * rather than a guess, the same reasoning as marking seeded data.
   */
  ledger_posted: model.boolean().default(false),
  notes: model.text().nullable(),
  metadata: model.json().nullable(),
})

export default PurchaseOrderDelivery
