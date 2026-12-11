import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import {
  getTenantContext,
  requireTenantScope,
  TENANCY_MODULE,
  type TenancyModuleService,
} from "@cortex/tenancy"
import { z } from "zod"

import { getActorId } from "../../../../../lib/actor"
import { sendZodError } from "../../../../../lib/api-errors"
import {
  assignProjectMembership,
  membershipView,
  removeProjectMembership,
} from "../../../../../lib/tenancy/project-membership"
import { wmsOf } from "../../_lib"

/**
 * One person's role and scope in the Project the caller works in.
 *
 * Authorization (`wms_team`, see modules/wms/policy) confines the caller to
 * their own Project's people; the SRS assignment rules (who may give which
 * role, at which levels, how many ULBs) are checked by
 * `assignProjectMembership`.
 */

const SetMembershipSchema = z.object({
  /** SRS role code: SA, PA, MG, DE, UA, CR, FE or VW. */
  role: z.string().min(1, "Choose a role"),
  /** Circle / ULB / DMA / Sub-DMA ids; empty = the whole Project. */
  node_ids: z.array(z.string().min(1)).max(50),
})

/** The caller, as the assignment rules see them. */
function assignerOf(req: MedusaRequest) {
  const context = getTenantContext()
  return {
    userId: getActorId(req),
    role: context?.kind === "tenant" ? context.role : null,
    paths: context?.kind === "tenant" ? [...context.scopePaths] : [],
  }
}

/** GET /admin/wms/team/:id — the person's role and scope in this Project. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  const membership = (
    await tenancy.getMembershipsForUsers([req.params.id], requireTenantScope())
  ).get(req.params.id)
  if (!membership) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This person is not a member of this Project")
  }
  res.json({ membership: await membershipView(wmsOf(req), membership) })
}

/**
 * POST /admin/wms/team/:id `{ role, node_ids }` — give the person a role and
 * scope in this Project, or change them. Takes effect on their next request.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = SetMembershipSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const membership = await assignProjectMembership(req, {
    userId: req.params.id,
    tenantId: requireTenantScope(),
    role: parsed.data.role,
    nodeIds: parsed.data.node_ids,
    assigner: assignerOf(req),
  })
  res.json({ membership })
}

/** DELETE /admin/wms/team/:id — remove the person from this Project. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const removed = await removeProjectMembership(
    req,
    req.params.id,
    requireTenantScope(),
    assignerOf(req)
  )
  res.json({ user_id: req.params.id, removed })
}
