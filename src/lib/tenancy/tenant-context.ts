import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  createTenantContextMiddleware,
  getTenantContext,
  type TenantAwareRequest,
} from "@cortex/tenancy"
import { UAM_MODULE } from "@cortex/uam"

import { ApiErrorCode, sendError } from "../api-errors"

/**
 * The platform-wide role of the UMPESL Super Admin. It manages Projects and
 * gives people their first membership of one, but sees NO business data of
 * a Project without its own membership there (SRS DL-19, BR-T-06).
 */
export const PLATFORM_ADMIN_ROLE = "super_admin"

/** Narrow UAM surface used to recognise platform administrators. */
interface UamRoleNames {
  getUserRoleNames: (userId: string) => Promise<string[]>
}

/**
 * Whether a user is a platform administrator.
 *
 * @param req - The request (its container resolves UAM).
 * @param userId - The user to check.
 */
export async function isPlatformAdmin(
  req: MedusaRequest,
  userId: string
): Promise<boolean> {
  const roles = await req.scope.resolve<UamRoleNames>(UAM_MODULE).getUserRoleNames(userId)
  return roles.includes(PLATFORM_ADMIN_ROLE)
}

/**
 * WMS tenant context for every admin request: the membership of the
 * Project the person last chose (from `@cortex/tenancy`, never the token),
 * with its role and scope — or `none` for someone with no active
 * membership. A platform administrator without a membership is `none` too,
 * flagged `platformAdmin` for the management screens only. Project-scoped
 * WMS routes also register {@link requireTenantAssigned}, which refuses
 * `none`.
 */
export const tenantContextMiddleware = createTenantContextMiddleware({
  isPlatformAdmin,
  onDenied: (res, _reason, message) =>
    sendError(res, ApiErrorCode.FORBIDDEN, message, 403),
})

/**
 * The tenant scope for authorization (`P.attr.scopes.tenant`): the current
 * Project's id, or none.
 */
export function tenantScopeIds(): string[] {
  const context = getTenantContext()
  return context?.kind === "tenant" ? [context.tenantId] : []
}

/**
 * The network scope for authorization (`P.attr.scopes.network`): the
 * Circle / ULB / DMA / Sub-DMA scope paths the person is narrowed to in the
 * current Project, including active temporary grants. Empty for a member of
 * the whole Project — the hierarchy rule then does not narrow them.
 */
export function networkScopePaths(): string[] {
  const context = getTenantContext()
  return context?.kind === "tenant" ? [...context.scopePaths] : []
}

/**
 * Refuse people with no Project membership on Project-scoped routes. Reads
 * the context the `/admin/*` tenant middleware already resolved — no second
 * lookup.
 */
export function requireTenantAssigned(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): void {
  const context = (req as MedusaRequest & TenantAwareRequest).tenantContext
  if (!context || context.kind === "none") {
    sendError(
      res,
      ApiErrorCode.FORBIDDEN,
      "You do not have access to a project. Contact your administrator.",
      403
    )
    return
  }
  next()
}
