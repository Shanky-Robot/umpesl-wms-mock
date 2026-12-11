import { model } from "@medusajs/framework/utils"

/**
 * Store → warehouse stock request (F4.1 §3.4).
 *
 * The counterpart to a purchase order: a PO buys from a vendor, an indent draws
 * from the warehouse. Both exist because the warehouse sits in the middle of two
 * different relationships.
 */
export const IndentStatus = {
  DRAFT: "draft",
  SUBMITTED: "submitted",
  APPROVED: "approved",
  PARTIALLY_FULFILLED: "partially_fulfilled",
  FULFILLED: "fulfilled",
  CANCELLED: "cancelled",
} as const

export type IndentStatusValue =
  (typeof IndentStatus)[keyof typeof IndentStatus]

const Indent = model.define("indent", {
  id: model.id().primaryKey(),
  indent_number: model.text().unique(),
  store_location_id: model.text().searchable(),
  warehouse_location_id: model.text().searchable(),
  status: model.enum(Object.values(IndentStatus)).default(IndentStatus.DRAFT),

  requested_date: model.dateTime(),
  required_by_date: model.dateTime().nullable(),

  requested_by: model.text(),
  approved_by: model.text().nullable(),
  approved_at: model.dateTime().nullable(),

  notes: model.text().nullable(),
  metadata: model.json().nullable(),
}).indexes([
  {
    // Store-scoped list is the store user's home screen, and the authorization
    // filter runs against this column on every request.
    on: ["store_location_id", "status"],
    where: "deleted_at IS NULL",
  },
])

export default Indent
