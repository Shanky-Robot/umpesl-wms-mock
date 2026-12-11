import { model } from "@medusajs/framework/utils"

export const ApprovalStatus = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
} as const

const PurchaseOrderApproval = model.define("purchase_order_approval", {
  id: model.id().primaryKey(),
  purchase_order_id: model.text().searchable(),
  approver_id: model.text().searchable(),
  approval_level: model.number().default(1),
  status: model
    .enum(Object.values(ApprovalStatus))
    .default(ApprovalStatus.PENDING),
  comments: model.text().nullable(),
  approved_at: model.dateTime().nullable(),
})

export default PurchaseOrderApproval
