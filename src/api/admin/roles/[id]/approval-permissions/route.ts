import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { authContextOf } from "../../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const ApprovalPermissionEntrySchema = z.object({
  module: z.string().min(1),
  entity_type: z.string().min(1),
  approval_limit: z.number().nonnegative().optional().default(0),
  can_approve_cross_department: z.boolean().optional().default(false),
  can_approve_high_risk: z.boolean().optional().default(false),
  conditions: z.record(z.unknown()).optional().default({}),
})

const SetRoleApprovalPermissionsSchema = z.object({
  permissions: z.array(ApprovalPermissionEntrySchema),
})

/**
 * GET /admin/roles/:id/approval-permissions
 * Returns all module-level approval permissions for a role.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    await uamService.retrieveRole(id)
    const permissions = await uamService.getRoleApprovalPermissions(id)
    res.json({ permissions })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Role not found", 404)
      return
    }
    throw error
  }
}

/**
 * PUT /admin/roles/:id/approval-permissions
 * Bulk replace all approval permissions for a role.
 * Sending an empty array clears all module-level permissions (role falls back
 * to its global approval_limit).
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const body = SetRoleApprovalPermissionsSchema.parse(req.body)
    const authUser = authContextOf(req)
    const actorId = authUser?.actor_id || "system"

    const role = await uamService.retrieveRole(id)
    if (role.is_system_role) {
      sendError(res, ApiErrorCode.FORBIDDEN, "Cannot modify approval permissions for system roles", 403)
      return
    }

    const permissions = await uamService.setRoleApprovalPermissions(
      id,
      body.permissions,
      actorId,
    )

    res.json({ permissions })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Role not found", 404)
      return
    }
    throw error
  }
}
