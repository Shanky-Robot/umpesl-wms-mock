import { model } from "@medusajs/framework/utils"

export const LineItemStatus = {
  PENDING: "pending",
  PARTIALLY_RECEIVED: "partially_received",
  RECEIVED: "received",
  CANCELLED: "cancelled",
} as const

const PurchaseOrderLineItem = model.define("purchase_order_line_item", {
  id: model.id().primaryKey(),
  purchase_order_id: model.text().searchable(),
  part_id: model.text().nullable(),

  /**
   * Medusa `inventory_item.id`. Distinct from `part_id`, which is free text and
   * has never been constrained to anything — F4.1 scoped replacing it and did
   * not. A receipt can only post to the ledger when this is set, so it is the
   * field the replenishment engine depends on.
   */
  inventory_item_id: model.text().nullable(),
  description: model.text(),
  quantity_ordered: model.number(),
  quantity_received: model.number().default(0),
  unit_of_measure: model.text().default("EA"),
  unit_price: model.bigNumber(),
  total_price: model.bigNumber(),
  expected_delivery_date: model.dateTime().nullable(),
  actual_delivery_date: model.dateTime().nullable(),
  status: model
    .enum(Object.values(LineItemStatus))
    .default(LineItemStatus.PENDING),
  notes: model.text().nullable(),
  metadata: model.json().nullable(),
})

export default PurchaseOrderLineItem
