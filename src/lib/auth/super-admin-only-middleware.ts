/**
 * Restrict a route group to `super_admin` until it has real authorization.
 *
 * Used for the UAM approval-request routes (`/admin/approval-requests*`,
 * `/admin/me/pending-approvals`). They are not in the Cerbos route map and had
 * no authorization middleware at all, and `approveRequest` checks only the
 * request's status — not who is approving — so any signed-in user could
 * approve, reject or escalate any request. The approval system is being
 * redesigned (Approval Workflows); until then only a super admin may use it.
 *
 * Fails closed: no actor → 401, a role-lookup error → 503.
 */

import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"

import { ApiErrorCode, sendError } from "../api-errors"
import { logger } from "../logger"

/** Narrow UAM surface the guard needs. */
interface UamRoleNames {
  getUserRoleNames: (userId: string) => Promise<string[]>
}

export async function superAdminOnlyMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): Promise<void> {
  const actorId = (req as MedusaRequest & { auth_context?: { actor_id?: string } })
    .auth_context?.actor_id
  if (!actorId) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  let roles: string[]
  try {
    roles = await req.scope.resolve<UamRoleNames>(UAM_MODULE).getUserRoleNames(actorId)
  } catch (error) {
    logger.error(
      `[super-admin-only] role lookup failed for ${actorId}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
    sendError(
      res,
      ApiErrorCode.SERVICE_UNAVAILABLE,
      "Authorization service unavailable",
      503
    )
    return
  }

  if (!roles.includes("super_admin")) {
    sendError(
      res,
      ApiErrorCode.FORBIDDEN,
      "Approval requests are restricted to super admins while approvals are being redesigned.",
      403
    )
    return
  }

  next()
}
