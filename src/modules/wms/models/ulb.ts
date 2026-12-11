import { model } from "@medusajs/framework/utils"
import { scopePathColumns, tenantColumns } from "@cortex/tenancy"

/**
 * Whether a ULB is live (SRS BR-H-11, DEP-03).
 *
 * - `pending` — its Circle is not approved yet, or (for a ULB added to an
 *   approved Circle) its own addition is waiting for a checker. No users
 *   can be given it and no DMAs or data go under it.
 * - `active` — approved; its Circle can never change again.
 */
export enum UlbStatus {
  PENDING = "pending",
  ACTIVE = "active",
}

/**
 * Urban Local Body — the isolation unit inside a Project (SRS DL-07):
 * Project → Circle → **ULB** → DMA → Sub-DMA.
 *
 * Tenant-scoped: `tenant_id` is the Project. The scope path is
 * `circle/ulb`, so the ULB-level assignment of a ULB Admin covers its whole
 * network and nothing next to it.
 */
const Ulb = model
  .define("wms_ulb", {
    id: model.id({ prefix: "ulb" }).primaryKey(),
    ...tenantColumns(),
    /** `circle/ulb` ids. Set by the service, never by clients. */
    ...scopePathColumns(),
    /** The ULB's Circle — locked once the ULB is active (BR-H-08). */
    circle_id: model.text(),
    /** Unique within the Project, stored upper-case; locked once active. */
    code: model.text(),
    name: model.text().searchable(),
    /** Hindi name (BR-H-11). */
    name_hi: model.text().nullable(),
    status: model.enum(UlbStatus).default(UlbStatus.PENDING),
    /**
     * Who added a ULB to an already approved Circle — that addition needs
     * its own checker (BR-H-11). Null for ULBs approved with their Circle.
     */
    submitted_by: model.text().nullable(),
    approved_by: model.text().nullable(),
    approved_at: model.dateTime().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([
    { on: ["tenant_id"] },
    { on: ["tenant_id", "scope_path"] },
    { on: ["circle_id"] },
    { on: ["tenant_id", "code"], unique: true },
  ])

export default Ulb
