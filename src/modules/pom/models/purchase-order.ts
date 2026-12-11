import { model } from "@medusajs/framework/utils"

export const PurchaseOrderStatus = {
  DRAFT: "draft",
  SUBMITTED: "submitted",
  APPROVED: "approved",
  IN_PROGRESS: "in_progress",
  PARTIALLY_DELIVERED: "partially_delivered",
  DELIVERED: "delivered",
  CLOSED: "closed",
  CANCELLED: "cancelled",
} as const

const PurchaseOrder = model.define("purchase_order", {
  id: model.id().primaryKey(),
  po_number: model.text().unique(),
  vendor_id: model.text().searchable(),

  /**
   * Destination warehouse (Medusa `stock_location.id`). NULLABLE for orders
   * raised before F5.1: without it a receipt cannot post to the ledger, because
   * "goods arrived" is meaningless until you know where.
   */
  location_id: model.text().nullable(),

  /** `manual` or `auto` — which path raised this order (F5.1 FR-45). */
  origin: model.text().default("manual"),
  status: model
    .enum(Object.values(PurchaseOrderStatus))
    .default(PurchaseOrderStatus.DRAFT),
  order_date: model.dateTime(),
  expected_delivery_date: model.dateTime(),
  actual_delivery_date: model.dateTime().nullable(),
  total_amount: model.bigNumber().default(0),
  currency: model.text().default("INR"),
  payment_terms: model.text().nullable(),
  shipping_address: model.json().nullable(),
  billing_address: model.json().nullable(),
  notes: model.text().nullable(),
  created_by: model.text().searchable(),
  approved_by: model.text().nullable(),
  approved_at: model.dateTime().nullable(),
  cancelled_at: model.dateTime().nullable(),
  cancellation_reason: model.text().nullable(),
  department: model.text().nullable(),
  priority: model
    .enum(["low", "medium", "high", "critical"])
    .default("medium"),
  version: model.number().default(1),
  parent_po_id: model.text().nullable(),
  contract_id: model.text().nullable(),
  metadata: model.json().nullable(),
})

export default PurchaseOrder
