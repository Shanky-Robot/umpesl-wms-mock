import { model } from "@medusajs/framework/utils"
import { tenantColumns } from "@cortex/tenancy"

/** Lifecycle of a meter in the field. */
export enum MeterStatus {
  INSTALLED = "installed",
  ACTIVE = "active",
  FAULTY = "faulty",
  REMOVED = "removed",
}

/**
 * The smart meter registry (~31,000 across UMPESL).
 *
 * The SERIAL is unique GLOBALLY, not just per Project: the smart-meter
 * ingestion API receives only a serial from the vendor and resolves the
 * owning Project and ULB from this registry (never from the payload), so a
 * serial must identify exactly one meter, in exactly one ULB.
 */
const SmartMeter = model
  .define("wms_smart_meter", {
    id: model.id({ prefix: "mtr" }).primaryKey(),
    ...tenantColumns(),
    /** The scope path of the Sub-DMA this sits in, or of its ULB while it is
     *  not placed in one. Set by the service, never by clients. */
    scope_path: model.text().nullable(),
    /** The ULB the meter belongs to. */
    ulb_id: model.text(),
    serial: model.text().unique(),
    vendor: model.text().nullable(),
    /** Nominal size, e.g. "DN15". */
    size: model.text().default("DN15"),
    status: model.enum(MeterStatus).default(MeterStatus.INSTALLED),
    consumer_id: model.text().nullable(),
    sub_dma_id: model.text().nullable(),
    installed_at: model.dateTime().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([
    { on: ["tenant_id"] },
    { on: ["tenant_id", "scope_path"] },
    { on: ["consumer_id"] },
    { on: ["sub_dma_id"] },
    { on: ["ulb_id"] },
  ])

export default SmartMeter
