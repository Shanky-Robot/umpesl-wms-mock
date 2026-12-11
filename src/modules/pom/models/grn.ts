import { model } from "@medusajs/framework/utils"

/**
 * Warehouse → store dispatch and receipt (F4.1 §3.5).
 *
 * **Distinct from `purchase_order_delivery`**, which records the vendor →
 * warehouse receipt. Both are needed: merging them would erase the direction of
 * stock flow, and every downstream feature — replenishment, forecasting,
 * routing — depends on knowing which way goods moved.
 */
export const GrnStatus = {
  DISPATCHED: "dispatched",
  IN_TRANSIT: "in_transit",
  RECEIVED: "received",
  PARTIALLY_RECEIVED: "partially_received",
  CANCELLED: "cancelled",
} as const

export type GrnStatusValue = (typeof GrnStatus)[keyof typeof GrnStatus]

const Grn = model.define("grn", {
  id: model.id().primaryKey(),
  grn_number: model.text().unique(),

  /** Nullable — a warehouse may push stock without a store request (FR-18). */
  indent_id: model.text().nullable(),

  from_location_id: model.text().searchable(),
  to_location_id: model.text().searchable(),
  status: model.enum(Object.values(GrnStatus)).default(GrnStatus.DISPATCHED),

  dispatched_at: model.dateTime(),
  dispatched_by: model.text(),
  received_at: model.dateTime().nullable(),
  received_by: model.text().nullable(),

  /**
   * Free-text stub for Route Planning. Deliberately not a foreign key: there is
   * no fleet model yet, and inventing one now would guess at a schema that
   * feature should own.
   */
  vehicle_ref: model.text().nullable(),

  notes: model.text().nullable(),
  metadata: model.json().nullable(),
}).indexes([
  {
    on: ["to_location_id", "status"],
    where: "deleted_at IS NULL",
  },
])

export default Grn
