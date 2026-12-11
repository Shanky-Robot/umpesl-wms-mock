import type { MedusaRequest } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  TENANCY_MODULE,
  type TenancyModuleService,
  type TenantMembershipRecord,
} from "@cortex/tenancy"

import { WMS_MODULE, type WmsModuleService } from "../../modules/wms"
import { type Assigner, validateRoleAssignment } from "../../modules/wms/roles"
import { describeScopePaths, scopePathLabeller, scopePathsForNodes, type ScopeNodeView } from "./network-scope"

/**
 * Giving a person a role and scope in a Project, shared by the team routes
 * (Project admins, ULB Admins) and the platform administrator's route.
 *
 * Every change is checked against the SRS assignment rules
 * (`validateRoleAssignment`) twice: the NEW role and scope must be ones the
 * assigner may give, and so must the person's CURRENT ones — a ULB Admin
 * cannot re-scope, or remove, a Project Admin.
 */

/** A membership as the admin screens show it. */
export interface MembershipView {
  user_id: string
  tenant_id: string
  role: string | null
  status: string
  whole_project: boolean
  scope: ScopeNodeView[]
}

/** The change being made. */
export interface MembershipChange {
  userId: string
  tenantId: string
  role: string
  /** Node ids; empty = the whole Project. */
  nodeIds: string[]
  assigner: Assigner & { userId: string }
}

/**
 * Create or replace the person's membership of the Project.
 *
 * @throws MedusaError NOT_FOUND for an unknown user; NOT_ALLOWED for a change
 *   the assigner may not make (including to their own access); INVALID_DATA
 *   for a role and scope that break the rules.
 */
export async function assignProjectMembership(
  req: MedusaRequest,
  change: MembershipChange
): Promise<MembershipView> {
  await assertUserExists(req, change.userId)
  assertNotSelf(change.userId, change.assigner.userId)
  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  const wms = req.scope.resolve<WmsModuleService>(WMS_MODULE)

  await assertMayChangeCurrent(tenancy, change.userId, change.tenantId, change.assigner)
  const paths = await scopePathsForNodes(wms, change.tenantId, change.nodeIds)
  validateRoleAssignment(
    { role: change.role, paths },
    change.assigner,
    await scopePathLabeller(wms, paths)
  )
  const membership = await tenancy.assignUserTenant(change.userId, change.tenantId, {
    role: change.role,
    scopePaths: paths,
    assignedBy: change.assigner.userId,
  })
  return await membershipView(wms, membership)
}

/**
 * Remove the person from the Project (they keep their sign-in and any other
 * Project's membership).
 *
 * @returns Whether there was a membership to remove.
 */
export async function removeProjectMembership(
  req: MedusaRequest,
  userId: string,
  tenantId: string,
  assigner: Assigner & { userId: string }
): Promise<boolean> {
  assertNotSelf(userId, assigner.userId)
  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  await assertMayChangeCurrent(tenancy, userId, tenantId, assigner)
  return await tenancy.unassignUserTenant(userId, tenantId)
}

/** A membership with its scope named. */
export async function membershipView(
  wms: WmsModuleService,
  membership: TenantMembershipRecord
): Promise<MembershipView> {
  const paths = [...(membership.scope_paths ?? [])]
  return {
    user_id: membership.user_id,
    tenant_id: membership.tenant_id,
    role: membership.role ?? null,
    status: membership.status,
    whole_project: paths.length === 0,
    scope: await describeScopePaths(wms, paths),
  }
}

/** The assigner must be allowed to give the person's CURRENT role and scope too. */
async function assertMayChangeCurrent(
  tenancy: TenancyModuleService,
  userId: string,
  tenantId: string,
  assigner: Assigner
): Promise<void> {
  const current = (await tenancy.getMembershipsForUsers([userId], tenantId)).get(userId)
  if (!current?.role) return
  try {
    validateRoleAssignment({ role: current.role, paths: [...(current.scope_paths ?? [])] }, assigner)
  } catch {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "You cannot change this person's access: their role or scope is outside what you can give."
    )
  }
}

/** Nobody changes their own role or scope (segregation of duties). */
function assertNotSelf(userId: string, assignerId: string): void {
  if (userId === assignerId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You cannot change your own access.")
  }
}

/** 404 unless the user exists — assigning a ghost id would orphan a row. */
async function assertUserExists(req: MedusaRequest, userId: string): Promise<void> {
  const users = await req.scope
    .resolve(Modules.USER)
    .listUsers({ id: userId }, { select: ["id"] })
  if (users.length === 0) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "User not found")
  }
}
