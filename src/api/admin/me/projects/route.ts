import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { TENANCY_MODULE, type TenancyModuleService } from "@cortex/tenancy"
import { z } from "zod"

import { sendZodError } from "../../../../lib/api-errors"
import { rolePreset } from "../../../../modules/wms/roles"

const SelectSchema = z.object({ tenant_id: z.string().min(1) })

/** The signed-in user's id; these routes need one. */
function actorOf(req: MedusaRequest): string {
  const id = (req as MedusaRequest & { auth_context?: { actor_id?: string } }).auth_context
    ?.actor_id
  if (!id) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Authentication required")
  return id
}

/**
 * GET /admin/me/projects — the Project drop-down (SRS BR-T-07): only
 * Projects where the user has an active membership, the current one first,
 * each with the user's role there.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  const choices = await tenancy.listUserMemberships(actorOf(req))
  res.json({
    projects: choices.map(({ tenant, membership }, index) => ({
      id: tenant.id,
      code: tenant.code,
      name: tenant.name,
      role: membership.role ?? null,
      role_name: rolePreset(membership.role)?.name ?? null,
      current: index === 0,
    })),
  })
}

/**
 * POST /admin/me/projects `{ tenant_id }` — switch Project. The choice is
 * remembered, and the user's next request acts with that Project's role
 * and scope. A Project they are not a member of is "not found".
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = SelectSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  await tenancy.selectUserTenant(actorOf(req), parsed.data.tenant_id)
  res.json({ tenant_id: parsed.data.tenant_id })
}
