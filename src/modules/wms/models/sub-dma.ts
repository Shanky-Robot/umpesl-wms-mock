import { model } from "@medusajs/framework/utils"
import { scopePathColumns, tenantColumns } from "@cortex/tenancy"

/**
 * Sub-DMA — a subdivision of a DMA (~110 across UMPESL), always in its
 * DMA's ULB. Codes are unique within the DMA (SRS BR-H-11).
 */
const SubDma = model
  .define("wms_sub_dma", {
    id: model.id({ prefix: "sdma" }).primaryKey(),
    ...tenantColumns(),
    /** Position in the Project (`circle/ulb/dma/sub-dma` ids) — see
     *  `@cortex/tenancy` scope paths. Set by the service, never by clients. */
    ...scopePathColumns(),
    /** The ULB of its DMA. */
    ulb_id: model.text(),
    dma_id: model.text(),
    /** Normalised like a DMA code; locked once a consumer or meter sits in
     *  the Sub-DMA (BR-H-09). */
    code: model.text(),
    /** The code as typed or imported, when normalising changed it. */
    original_code: model.text().nullable(),
    name: model.text().searchable(),
    /** Hindi name (BR-H-10). */
    name_hi: model.text().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([
    { on: ["tenant_id"] },
    { on: ["tenant_id", "scope_path"] },
    { on: ["ulb_id"] },
    { on: ["dma_id", "code"], unique: true },
  ])

export default SubDma
