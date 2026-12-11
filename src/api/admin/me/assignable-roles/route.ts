import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { TenantAwareRequest } from "@cortex/tenancy"

import { LEVEL_LABEL, rolePreset, WMS_ROLE_PRESETS } from "../../../../modules/wms/roles"

/**
 * GET /admin/me/assignable-roles — the roles the caller may give people in
 * the Project they are working in, each with the levels it can be assigned
 * at FROM THIS CALLER (SRS §4, BR-U-01, BR-P-07: a ULB Admin gives Control
 * Room operators, Field Engineers and Viewers DMAs and Sub-DMAs only). The platform administrator without a
 * membership assigns as a Super Admin.
 *
 * Drives the role and area pickers; the server re-checks every assignment
 * (`validateRoleAssignment`).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const context = (req as MedusaRequest & TenantAwareRequest).tenantContext
  const role =
    context?.kind === "tenant" ? context.role : context?.platformAdmin ? "SA" : null
  const me = rolePreset(role)
  const byUlbAdmin = me?.code === "UA"
  res.json({
    assigner: me ? { code: me.code, name: me.name } : null,
    roles: me
      ? WMS_ROLE_PRESETS.filter((r) => r.assignableBy.includes(me.code)).map((r) => {
          const levels = byUlbAdmin
            ? r.levels.filter((l) => l === "dma" || l === "sub_dma")
            : r.levels
          return {
            code: r.code,
            name: r.name,
            description: r.description,
            levels: levels.map((level) => ({ level, label: LEVEL_LABEL[level] })),
            single: r.single === true,
            multi_ulb:
              r.multiUlb === "yes" || (r.multiUlb === "by_sa_pa" && (me.code === "SA" || me.code === "PA")),
          }
        })
      : [],
  })
}
