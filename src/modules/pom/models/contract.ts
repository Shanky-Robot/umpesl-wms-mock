import { model } from "@medusajs/framework/utils"

export const ContractStatus = {
  DRAFT: "draft",
  ACTIVE: "active",
  EXPIRED: "expired",
  TERMINATED: "terminated",
} as const

const Contract = model.define("contract", {
  id: model.id().primaryKey(),
  contract_number: model.text().unique(),
  vendor_id: model.text().searchable(),
  title: model.text().searchable(),
  description: model.text().nullable(),
  start_date: model.dateTime(),
  end_date: model.dateTime(),
  total_value: model.bigNumber().default(0),
  currency: model.text().default("INR"),
  status: model
    .enum(Object.values(ContractStatus))
    .default(ContractStatus.DRAFT),
  terms_and_conditions: model.text().nullable(),
  metadata: model.json().nullable(),
})

export default Contract
