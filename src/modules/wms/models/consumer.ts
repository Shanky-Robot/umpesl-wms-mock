import { model } from "@medusajs/framework/utils"
import { tenantColumns } from "@cortex/tenancy"

/** Tariff category of a water connection. */
export enum ConsumerCategory {
  DOMESTIC = "domestic",
  COMMERCIAL = "commercial",
  INDUSTRIAL = "industrial",
  INSTITUTIONAL = "institutional",
  BULK = "bulk",
}

/** Whether a connection is in service. */
export enum ConsumerStatus {
  ACTIVE = "active",
  INACTIVE = "inactive",
}

/**
 * A water consumer (connection) in a ULB — the leaf of the hierarchy.
 * The consumer number is unique within the ULB.
 */
const Consumer = model
  .define("wms_consumer", {
    id: model.id({ prefix: "cons" }).primaryKey(),
    ...tenantColumns(),
    /** The scope path of the Sub-DMA this sits in, or of its ULB while it is
     *  not placed in one (then only users of the whole ULB see it). Set by the
     *  service, never by clients. */
    scope_path: model.text().nullable(),
    /** The ULB the connection belongs to. */
    ulb_id: model.text(),
    consumer_number: model.text(),
    name: model.text().searchable(),
    category: model.enum(ConsumerCategory).default(ConsumerCategory.DOMESTIC),
    status: model.enum(ConsumerStatus).default(ConsumerStatus.ACTIVE),
    address: model.text().nullable(),
    phone: model.text().nullable(),
    /** Where the connection sits in the network. */
    sub_dma_id: model.text().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([
    { on: ["tenant_id"] },
    { on: ["tenant_id", "scope_path"] },
    { on: ["sub_dma_id"] },
    { on: ["ulb_id"] },
    { on: ["tenant_id", "ulb_id", "consumer_number"], unique: true },
  ])

export default Consumer
