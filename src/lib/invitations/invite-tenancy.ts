import type { MedusaRequest } from "@medusajs/framework/http"
import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  normalizeScopePaths,
  TENANCY_MODULE,
  type TenancyModuleService,
  type TenantAwareRequest,
} from "@cortex/tenancy"
import { UAM_MODULE, type UAMService } from "@cortex/uam"

import { scopePathLabeller, scopePathsForNodes } from "../tenancy/network-scope"
import { WMS_MODULE, type WmsModuleService } from "../../modules/wms"
import { validateRoleAssignment } from "../../modules/wms/roles"

/**
 * Where an invitee will work: a Project, their role there and, optionally,
 * Circle / ULB / DMA / Sub-DMA nodes inside it. Decided when the invitation
 * is SENT (from who is inviting, under the SRS assignment rules), stored on
 * the invitation's `metadata.tenancy`, and applied when the user is created
 * (subscribers/user-created.ts) — never chosen by the invitee.
 */
export interface InviteTenancy {
  tenant_id: string
  /** SRS role code in that Project. */
  role: string
  /** Scope paths inside the Project; empty = the whole Project. */
  scope_paths: string[]
}

/** What the inviter asked for (node ids, never paths). */
export interface InviteTenancyRequest {
  tenant_id?: string
  role?: string
  node_ids?: string[]
}

/**
 * Work out the invitee's Project, role and scope from the request and who
 * is inviting:
 *
 * - **A Project member** — always their own Project (naming another is
 *   refused), with a role and scope they may give (`validateRoleAssignment`:
 *   a ULB Admin invites Field Engineers and Viewers into their own ULB's
 *   DMAs and Sub-DMAs, a Project Admin anyone).
 * - **The platform administrator** without a membership — any Project,
 *   assigning as its Super Admin (BR-T-03).
 * - **Anyone else** — no Project.
 *
 * No role means no Project: the invitee gets a sign-in only.
 *
 * @param req - The invite request (carries the inviter's tenant context).
 * @param asked - The inviter's choice.
 * @returns The invitee's tenancy, or undefined for none.
 * @throws MedusaError NOT_ALLOWED / INVALID_DATA for a choice beyond the
 *   inviter's reach.
 */
export async function resolveInviteTenancy(
  req: MedusaRequest,
  asked: InviteTenancyRequest | undefined
): Promise<InviteTenancy | undefined> {
  const nodeIds = asked?.node_ids ?? []
  if (!asked?.role) {
    if (asked?.tenant_id || nodeIds.length > 0) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose the invitee's role")
    }
    return undefined
  }
  const context = (req as MedusaRequest & TenantAwareRequest).tenantContext
  const assigner =
    context?.kind === "tenant"
      ? { tenantId: context.tenantId, role: context.role, paths: [...context.scopePaths] }
      : context?.platformAdmin && asked.tenant_id
        ? { tenantId: asked.tenant_id, role: "SA", paths: [] }
        : null
  if (!assigner) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "You have no Project, so you cannot invite people into one"
    )
  }
  if (asked.tenant_id && asked.tenant_id !== assigner.tenantId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You can only invite people into your own Project")
  }

  const wms = req.scope.resolve<WmsModuleService>(WMS_MODULE)
  const paths = await scopePathsForNodes(wms, assigner.tenantId, nodeIds)
  validateRoleAssignment({ role: asked.role, paths }, assigner, await scopePathLabeller(wms, paths))
  return { tenant_id: assigner.tenantId, role: asked.role, scope_paths: paths }
}

/**
 * Read a stored invitation's tenancy, defensively (it is JSON from the DB).
 * Invitations from before Project roles (no `role`) carry none.
 *
 * @param metadata - The invitation's metadata.
 */
export function readInviteTenancy(metadata: unknown): InviteTenancy | undefined {
  const tenancy = (metadata as { tenancy?: unknown } | null | undefined)?.tenancy as
    | { tenant_id?: unknown; role?: unknown; scope_paths?: unknown }
    | undefined
  if (
    !tenancy ||
    typeof tenancy.tenant_id !== "string" ||
    !tenancy.tenant_id ||
    typeof tenancy.role !== "string" ||
    !tenancy.role
  ) {
    return undefined
  }
  const paths = Array.isArray(tenancy.scope_paths)
    ? tenancy.scope_paths.filter((p): p is string => typeof p === "string")
    : []
  return { tenant_id: tenancy.tenant_id, role: tenancy.role, scope_paths: normalizeScopePaths(paths) }
}

/**
 * Apply an invitation's tenancy to a user. A person may belong to several
 * Projects, so this adds a membership of the invitation's Project — but
 * never replaces one they already have there (an invitation is not a
 * change of access; admins do that from the team screens).
 *
 * @param container - Request or subscriber container.
 * @param userId - The user to place.
 * @param tenancy - Where they will work.
 * @param assignedBy - Who invited them.
 * @returns "assigned", or "kept" when they already belong to that Project.
 */
export async function applyInviteTenancy(
  container: MedusaContainer,
  userId: string,
  tenancy: InviteTenancy,
  assignedBy: string | null
): Promise<"assigned" | "kept"> {
  const tenancyService = container.resolve<TenancyModuleService>(TENANCY_MODULE)
  const current = await tenancyService.getMembershipsForUsers([userId], tenancy.tenant_id)
  if (current.has(userId)) {
    return "kept"
  }
  await tenancyService.assignUserTenant(userId, tenancy.tenant_id, {
    role: tenancy.role,
    scopePaths: tenancy.scope_paths,
    assignedBy,
  })
  return "assigned"
}

/**
 * Refuse inviting an EXISTING user into a Project they already belong to —
 * their access there is changed from the team screens, not by invitation.
 *
 * @throws MedusaError CONFLICT.
 */
export async function assertInviteeNotMember(
  container: MedusaContainer,
  userId: string,
  tenancy: InviteTenancy | undefined
): Promise<void> {
  if (!tenancy) return
  const current = await container
    .resolve<TenancyModuleService>(TENANCY_MODULE)
    .getMembershipsForUsers([userId], tenancy.tenant_id)
  if (current.has(userId)) {
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "This person already has access to this Project. Change their role and scope from the team screen."
    )
  }
}

/**
 * The tenancy of the newest invitation for `email` that carries one — for
 * the `user.created` subscriber, which runs after the accept flow.
 */
export async function latestInviteTenancy(
  container: MedusaContainer,
  email: string
): Promise<{ tenancy: InviteTenancy; invitedBy: string | null } | undefined> {
  const uam = container.resolve<UAMService>(UAM_MODULE)
  const invitations = (await uam.getInvitationsByEmail(email)) as Array<{
    metadata?: unknown
    invited_by?: string | null
    created_at?: string | Date
  }>
  const newestFirst = [...invitations].sort(
    (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime()
  )
  for (const invitation of newestFirst) {
    const tenancy = readInviteTenancy(invitation.metadata)
    if (tenancy) return { tenancy, invitedBy: invitation.invited_by ?? null }
  }
  return undefined
}
