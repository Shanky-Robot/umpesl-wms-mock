import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"
import { authContextOf } from "../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const QuerySchema = z.object({
  module: z.string().min(1, "Module query parameter is required"),
})

/**
 * GET /admin/me/field-permissions?module=purchase_order
 * Returns the current user's effective field permissions for a module
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const authUser = authContextOf(req)
  if (!authUser?.actor_id) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  try {
    const query = QuerySchema.parse(req.query)
    const userId = authUser.actor_id
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

    // Get user's active roles
    const roles = await uamService.getUserRoles(userId)
    const roleIds = roles.map((r) => r.id)

    // Get effective field permissions
    const permissionsMap = await uamService.getFieldPermissions(
      roleIds,
      query.module,
    )

    // Convert Map to array for JSON serialization
    const permissions = Array.from(permissionsMap.values())

    res.json({
      user_id: userId,
      module: query.module,
      roles: roles.map((r) => ({ id: r.id, name: r.name })),
      permissions,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
