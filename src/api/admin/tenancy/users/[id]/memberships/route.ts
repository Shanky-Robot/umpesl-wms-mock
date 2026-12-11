import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { TENANCY_MODULE, type TenancyModuleService } from "@cortex/tenancy"
import { z } from "zod"

import { getActorId } from "../../../../../../lib/actor"
import { sendZodError } from "../../../../../../lib/api-errors"
import {
  assignProjectMembership,
  membershipView,
  removeProjectMembership,
} from "../../../../../../lib/tenancy/project-membership"
import { WMS_MODULE, type WmsModuleService } from "../../../../../../modules/wms"

/**
 * A person's memberships across Projects, for the platform administrator
 * (`/admin/tenancy*` is super-admin only, see api/middlewares.ts) — who
 * creates a Project's first Project Admin and can fix anyone's access.
 *
 * The platform administrator assigns as a Super Admin of the Project
 * (BR-T-03), under the same SRS assignment rules as everyone else. This
 * route manages access only; it shows no business data (DL-19).
 */

const AssignSchema = z.object({
  tenant_id: z.string().min(1, "Choose the Project"),
  role: z.string().min(1, "Choose a role"),
  /** Circle / ULB / DMA / Sub-DMA ids; empty = the whole Project. */
  node_ids: z.array(z.string().min(1)).max(50).default([]),
})

const RemoveSchema = z.object({ tenant_id: z.string().min(1, "Choose the Project") })

/** The platform administrator, as the assignment rules see them. */
const platformAssigner = (req: MedusaRequest) => ({
  userId: getActorId(req),
  role: "SA",
  paths: [],
})

/** GET /admin/tenancy/users/:id/memberships — every Project the person is in. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  const wms = req.scope.resolve<WmsModuleService>(WMS_MODULE)
  const memberships = await tenancy.listTenantMemberships(
    { user_id: req.params.id },
    { take: null }
  )
  res.json({
    memberships: await Promise.all(memberships.map((m) => membershipView(wms, m))),
  })
}

/**
 * POST /admin/tenancy/users/:id/memberships `{ tenant_id, role, node_ids }` —
 * give the person a role and scope in a Project, or change them.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AssignSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const membership = await assignProjectMembership(req, {
    userId: req.params.id,
    tenantId: parsed.data.tenant_id,
    role: parsed.data.role,
    nodeIds: parsed.data.node_ids,
    assigner: platformAssigner(req),
  })
  res.json({ membership })
}

/** DELETE /admin/tenancy/users/:id/memberships?tenant_id= — remove them from a Project. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const parsed = RemoveSchema.safeParse(req.query)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const removed = await removeProjectMembership(
    req,
    req.params.id,
    parsed.data.tenant_id,
    platformAssigner(req)
  )
  res.json({ user_id: req.params.id, removed })
}
