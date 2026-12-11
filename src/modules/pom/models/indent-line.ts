import { model } from "@medusajs/framework/utils"

export const IndentLineStatus = {
  PENDING: "pending",
  PARTIALLY_DISPATCHED: "partially_dispatched",
  DISPATCHED: "dispatched",
  CANCELLED: "cancelled",
} as const

const IndentLine = model.define("indent_line", {
  id: model.id().primaryKey(),
  indent_id: model.text().searchable(),
  inventory_item_id: model.text().searchable(),

  quantity_requested: model.number(),
  /**
   * NULLABLE rather than defaulted, so "not yet decided" stays distinguishable
   * from "approved zero" — the warehouse deliberately refusing a line is a
   * different fact from not having looked at it, and the store needs to see
   * which happened.
   */
  quantity_approved: model.number().nullable(),
  quantity_dispatched: model.number().default(0),

  /** Inherited from the item master; a differing line UOM is rejected (§8.1). */
  uom: model.text().default("EA"),
  status: model
    .enum(Object.values(IndentLineStatus))
    .default(IndentLineStatus.PENDING),
  notes: model.text().nullable(),
})

export default IndentLine
