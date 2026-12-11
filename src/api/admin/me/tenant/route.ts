import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  TENANCY_MODULE,
  type TenancyModuleService,
  type TenantAwareRequest,
} from "@cortex/tenancy"

import { describeScopePaths } from "../../../../lib/tenancy/network-scope"
import { WMS_MODULE, type WmsModuleService } from "../../../../modules/wms"
import { LEVEL_LABEL, rolePreset } from "../../../../modules/wms/roles"

/**
 * GET /admin/me/tenant — the Project the current request acts in, as
 * resolved by the tenant context middleware:
 *
 * - `{ kind: "tenant", tenant, role, scope }` — a member; `role` is their
 *   role in THIS Project, `scope` the Circle / ULB / DMA / Sub-DMA nodes
 *   they are narrowed to (empty = the whole Project), with active temporary
 *   grants included;
 * - `{ kind: "none", platform_admin }` — no Project membership (a platform
 *   administrator sees no business data until they have one, DL-19).
 *
 * Any signed-in user may ask about themselves; the admin shell shows it.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const context = (req as MedusaRequest & TenantAwareRequest).tenantContext
  if (context?.kind !== "tenant") {
    res.json({
      kind: "none",
      platform_admin: context?.platformAdmin === true,
      tenant: null,
      role: null,
      scope: [],
    })
    return
  }
  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  const [tenant] = await tenancy.listTenants({ id: context.tenantId })
  const preset = rolePreset(context.role)
  const scope = await describeScopePaths(
    req.scope.resolve<WmsModuleService>(WMS_MODULE),
    context.scopePaths
  )
  res.json({
    kind: "tenant",
    platform_admin: context.platformAdmin === true,
    tenant: tenant ? { id: tenant.id, code: tenant.code, name: tenant.name } : null,
    role: preset
      ? {
          code: preset.code,
          name: preset.name,
          levels: preset.levels.map((level) => ({ level, label: LEVEL_LABEL[level] })),
        }
      : null,
    scope,
  })
}
