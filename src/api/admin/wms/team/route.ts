import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import type { IUserModuleService } from "@medusajs/framework/types"
import {
  isWithinScopePath,
  requireScopePaths,
  requireTenantScope,
  TENANCY_MODULE,
  type TenancyModuleService,
} from "@cortex/tenancy"
import { z } from "zod"

import { sendZodError } from "../../../../lib/api-errors"
import { describeScopePaths } from "../../../../lib/tenancy/network-scope"
import { rolePreset } from "../../../../modules/wms/roles"
import { nodePath, wmsOf } from "../_lib"

/**
 * How a member relates to the node being viewed:
 * - `project` — works on the whole Project;
 * - `assigned` — assigned to this very node;
 * - `inherited` — assigned to a node above it (its Circle, ULB or DMA);
 * - `below` — assigned to a node under it;
 * - `area` — in the Project-wide list (no node given): narrowed to some nodes.
 */
export type TeamRelation = "project" | "assigned" | "inherited" | "below" | "area"

const QuerySchema = z.object({ node_id: z.string().min(1).optional() })

/**
 * GET /admin/wms/team?node_id=… — everyone in the Project who works on that
 * Circle / ULB / DMA / Sub-DMA, how, and with which role. The node is fetched
 * through the caller's own scope, so a narrowed user can only look at their
 * own part of the network (a ULB Admin names their ULB).
 *
 * Without `node_id`: everyone in the Project with their scope — for users of
 * the whole Project only.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = QuerySchema.safeParse(req.query)
  if (!parsed.success) return sendZodError(res, parsed.error)

  const tenantId = requireTenantScope()
  const nodeId = parsed.data.node_id
  const path = nodeId ? await nodePath(req, nodeId) : null
  if (path === null && requireScopePaths() !== null) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Only users of the whole Project can see the whole Project's team"
    )
  }

  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  const memberships = await tenancy.listTenantMemberships({ tenant_id: tenantId }, { take: null })
  const related = memberships
    .map((m) => {
      const paths = [...(m.scope_paths ?? [])]
      return { membership: m, paths, relation: relationTo(path, paths) }
    })
    .filter((m): m is typeof m & { relation: TeamRelation } => m.relation !== null)

  const users = related.length
    ? await req.scope
        .resolve<IUserModuleService>(Modules.USER)
        .listUsers({ id: related.map((m) => m.membership.user_id) })
    : []
  const byId = new Map(users.map((u) => [u.id, u]))
  const wms = wmsOf(req)

  const members = await Promise.all(
    related
      .filter((m) => byId.has(m.membership.user_id))
      .map(async ({ membership, paths, relation }) => {
        const user = byId.get(membership.user_id)!
        return {
          user_id: membership.user_id,
          email: user.email,
          name: [user.first_name, user.last_name].filter(Boolean).join(" ") || null,
          role: membership.role ?? null,
          role_name: rolePreset(membership.role)?.name ?? null,
          status: membership.status,
          relation,
          scope: await describeScopePaths(wms, paths),
        }
      })
  )
  const order: Record<TeamRelation, number> = {
    assigned: 0,
    below: 1,
    inherited: 2,
    area: 3,
    project: 4,
  }
  members.sort((a, b) => order[a.relation] - order[b.relation] || a.email.localeCompare(b.email))

  res.json({ tenant_id: tenantId, node_id: nodeId ?? null, members })
}

/** How a member with `paths` relates to the node at `nodePath` (null = whole list). */
function relationTo(nodePath: string | null, paths: string[]): TeamRelation | null {
  if (paths.length === 0) return "project"
  if (nodePath === null) return "area"
  if (paths.includes(nodePath)) return "assigned"
  if (paths.some((p) => isWithinScopePath(nodePath, p))) return "inherited"
  if (paths.some((p) => isWithinScopePath(p, nodePath))) return "below"
  return null
}
