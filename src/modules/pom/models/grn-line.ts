import { model } from "@medusajs/framework/utils"

const GrnLine = model.define("grn_line", {
  id: model.id().primaryKey(),
  grn_id: model.text().searchable(),
  /** Nullable — a warehouse push has no originating indent line. */
  indent_line_id: model.text().nullable(),
  inventory_item_id: model.text().searchable(),

  quantity_dispatched: model.number(),
  quantity_received: model.number().default(0),

  /**
   * Required whenever received differs from dispatched, in EITHER direction —
   * an over-receipt is as much a discrepancy as a shortfall, and discarding it
   * silently would leave the ledger disagreeing with the shelf (EC-2, EC-3).
   */
  variance_reason: model.text().nullable(),

  uom: model.text().default("EA"),
})

export default GrnLine
