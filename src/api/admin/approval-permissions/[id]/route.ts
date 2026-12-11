import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"
import { authContextOf } from "../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const UpdateApprovalPermissionSchema = z.object({
  approval_limit: z.number().nonnegative().optional(),
  can_approve_cross_department: z.boolean().optional(),
  can_approve_high_risk: z.boolean().optional(),
  conditions: z.record(z.unknown()).optional(),
  granted_by: z.string().optional(),
  expires_at: z.string().datetime().nullable().optional(),
  is_active: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * GET /admin/approval-permissions/:id
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const permission = await uamService.retrieveApprovalPermission(id)
    res.json({ approval_permission: permission })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Approval permission not found", 404)
      return
    }
    throw error
  }
}

/**
 * PUT /admin/approval-permissions/:id
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const body = UpdateApprovalPermissionSchema.parse(req.body)
    const authUser = authContextOf(req)
    const actorId = authUser?.actor_id || "system"

    const updateData: Record<string, unknown> = { updated_by: actorId }
    if (body.approval_limit !== undefined) updateData.approval_limit = body.approval_limit
    if (body.can_approve_cross_department !== undefined) updateData.can_approve_cross_department = body.can_approve_cross_department
    if (body.can_approve_high_risk !== undefined) updateData.can_approve_high_risk = body.can_approve_high_risk
    if (body.conditions !== undefined) updateData.conditions = body.conditions
    if (body.granted_by !== undefined) updateData.granted_by = body.granted_by
    if (body.expires_at !== undefined) updateData.expires_at = body.expires_at ? new Date(body.expires_at) : null
    if (body.is_active !== undefined) updateData.is_active = body.is_active
    if (body.metadata !== undefined) updateData.metadata = body.metadata

    await uamService.updateApprovalPermissions({ selector: { id }, data: updateData })
    const updated = await uamService.retrieveApprovalPermission(id)

    res.json({ approval_permission: updated })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Approval permission not found", 404)
      return
    }
    throw error
  }
}

/**
 * DELETE /admin/approval-permissions/:id
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    await uamService.deleteApprovalPermissions(id)
    res.status(204).send()
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Approval permission not found", 404)
      return
    }
    throw error
  }
}
