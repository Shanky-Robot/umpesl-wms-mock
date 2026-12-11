import { model } from "@medusajs/framework/utils"

/**
 * Kinds of stock movement (F4.1 §3.6).
 *
 * `WASTAGE` is first-class rather than a flavour of adjustment because the two
 * planned consumers need different answers from it: replenishment must replace
 * binned stock (the shelf still needs filling), while demand forecasting must
 * exclude it or it learns to predict spoilage as if it were sales. Netting them
 * into one type would make that distinction unrecoverable.
 */
export const MovementType = {
  PO_RECEIPT: "po_receipt",
  INDENT_ISSUE: "indent_issue",
  GRN_RECEIPT: "grn_receipt",
  ADJUSTMENT: "adjustment",
  TRANSFER_IN: "transfer_in",
  TRANSFER_OUT: "transfer_out",
  WASTAGE: "wastage",
} as const

export type MovementTypeValue =
  (typeof MovementType)[keyof typeof MovementType]

/**
 * The demand ledger — append-only history of every stock change (F4.1 §3.6).
 *
 * This is the single most important table in the feature. `inventory_level`
 * records the CURRENT balance; nothing in Medusa records how it got there, and
 * a forecast can only be trained on history. Every day without capture is a day
 * of training data permanently lost.
 *
 * **Append-only, enforced at the database layer** (`REVOKE UPDATE, DELETE` in
 * the migration, following the `audit_log` precedent). Corrections are posted as
 * compensating rows. A mutable ledger cannot be trusted as a training set, and
 * "we only ever update it carefully" is not a guarantee anyone can verify later.
 */
const StockMovement = model.define("stock_movement", {
  id: model.id().primaryKey(),
  inventory_item_id: model.text().searchable(),
  location_id: model.text().searchable(),

  /** SIGNED: positive is a receipt, negative an issue. */
  quantity: model.number(),
  movement_type: model.enum(Object.values(MovementType)),

  /** The document that caused this — `purchase_order` | `indent` | `grn`. */
  reference_type: model.text().nullable(),
  reference_id: model.text().nullable(),

  /**
   * BUSINESS date, deliberately separate from `created_at`. Backdated entry is
   * normal in this domain — a store records yesterday's wastage this morning —
   * and ordering history by entry time would silently corrupt the series.
   */
  occurred_at: model.dateTime(),

  /** Cost-sensitive (SC-2). */
  unit_cost: model.bigNumber().nullable(),

  /** Required for `adjustment` and `wastage`; free text otherwise. */
  reason: model.text().nullable(),

  /** Set on a compensating row, pointing at the movement it reverses. */
  reverses_movement_id: model.text().nullable(),

  created_by: model.text(),
}).indexes([
  {
    // The consumption-window query the reorder engine runs on every evaluation.
    on: ["inventory_item_id", "location_id", "occurred_at"],
    where: "deleted_at IS NULL",
  },
  {
    // "What did this GRN actually move?" — document trails.
    on: ["reference_type", "reference_id"],
    where: "deleted_at IS NULL",
  },
])

export default StockMovement
