import { model } from "@medusajs/framework/utils"
import { scopePathColumns, tenantColumns } from "@cortex/tenancy"

/**
 * Where a Circle is in its one-time approval (SRS BR-H-08 / BR-H-09).
 *
 * - `draft` — being set up; it and its ULB list can be edited or discarded.
 * - `submitted` — waiting for a checker; nothing can change.
 * - `approved` — LOCKED: the code, the ULB list and each ULB's Circle never
 *   change again. Names stay editable.
 *
 * A rejection sends the Circle back to `draft` with the checker's reason.
 */
export enum CircleStatus {
  DRAFT = "draft",
  SUBMITTED = "submitted",
  APPROVED = "approved",
}

/**
 * Circle — the one fixed grouping level between the Project and its ULBs
 * (SRS BR-H-01 / BR-H-02): Project → **Circle** → ULB → DMA → Sub-DMA.
 *
 * A Circle groups ULBs for reporting and scope; it is not an isolation
 * boundary (the Project is). Every ULB belongs to exactly one Circle, and
 * a ULB cannot go live until its Circle is approved (BR-H-11).
 *
 * Tenant-scoped: `tenant_id` is the Project. The scope path is the Circle's
 * own id, so an assignment at Circle level covers all its ULBs (BR-P-02).
 */
const Circle = model
  .define("wms_circle", {
    id: model.id({ prefix: "circ" }).primaryKey(),
    ...tenantColumns(),
    /** The Circle's own id — the root of its ULBs' paths. Set by the service. */
    ...scopePathColumns(),
    /** Unique within the Project, stored upper-case; locked on approval. */
    code: model.text(),
    name: model.text().searchable(),
    /** Hindi name (BR-H-11: every level carries an English and a Hindi name). */
    name_hi: model.text().nullable(),
    status: model.enum(CircleStatus).default(CircleStatus.DRAFT),
    /** The maker: who submitted it for approval. */
    submitted_by: model.text().nullable(),
    submitted_at: model.dateTime().nullable(),
    /** The checker — never the maker. */
    approved_by: model.text().nullable(),
    approved_at: model.dateTime().nullable(),
    /** The checker's reason for the last rejection, cleared on resubmit. */
    rejection_reason: model.text().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([
    { on: ["tenant_id"] },
    { on: ["tenant_id", "scope_path"] },
    { on: ["tenant_id", "code"], unique: true },
  ])

export default Circle
