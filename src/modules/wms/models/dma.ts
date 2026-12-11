import { model } from "@medusajs/framework/utils"
import { scopePathColumns, tenantColumns } from "@cortex/tenancy"

/**
 * District Metered Area — a hydraulically bounded part of a ULB's network
 * whose inflow is metered (~51 across UMPESL). Level below the ULB in the
 * hierarchy: Project → Circle → ULB → **DMA** → Sub-DMA → Consumer.
 *
 * Tenant-scoped: `tenant_id` is the Project, set by `stampTenant`. Codes are
 * unique within the DMA's ULB (SRS BR-H-11), not across the Project.
 */
const Dma = model
  .define("wms_dma", {
    id: model.id({ prefix: "dma" }).primaryKey(),
    ...tenantColumns(),
    /** Position in the Project (`circle/ulb/dma` ids) — see `@cortex/tenancy`
     *  scope paths. Set by the service, never by clients. */
    ...scopePathColumns(),
    /** The ULB this DMA is in. */
    ulb_id: model.text(),
    /** Normalised (`DMA_03` → `DMA-03`); locked once anything sits under
     *  the DMA (BR-H-09). */
    code: model.text(),
    /** The code as typed or imported, when normalising changed it. */
    original_code: model.text().nullable(),
    name: model.text().searchable(),
    /** Hindi name (BR-H-10). */
    name_hi: model.text().nullable(),
    description: model.text().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([
    { on: ["tenant_id"] },
    { on: ["tenant_id", "scope_path"] },
    { on: ["ulb_id"] },
    { on: ["tenant_id", "ulb_id", "code"], unique: true },
  ])

export default Dma
