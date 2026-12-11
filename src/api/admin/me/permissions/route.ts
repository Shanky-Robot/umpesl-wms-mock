import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../../../../lib/api-errors"
import { authContextOf } from "../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"
import { withProjectRolePermissions } from "../../../../lib/tenancy/project-role"

/**
 * GET /admin/me/permissions - Get the authenticated user's effective permissions
 * Returns aggregated permissions, roles, and attributes for the current user.
 *
 * WMS permissions are those of the role on the user's CURRENT Project
 * membership (switching Project switches them), exactly as the
 * authorization layer computes them — so the UI offers what the API allows.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const authUser = authContextOf(req)
  if (!authUser?.actor_id) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const userId = authUser.actor_id
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const [permissions, attributes, roles] = await Promise.all([
      uamService
        .getUserPermissions(userId)
        .then((global) => withProjectRolePermissions(uamService, global)),
      uamService.getUserAttributes(userId),
      uamService.getUserRoles(userId),
    ])

    res.json({
      user_id: userId,
      roles: roles.map((r) => ({ id: r.id, name: r.name })),
      permissions,
      attributes,
    })
  } catch (error) {
    throw error
  }
}
