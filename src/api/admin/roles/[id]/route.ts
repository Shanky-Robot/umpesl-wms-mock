import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"
import { withDomainTransaction } from "../../../../lib/with-domain-transaction"
import { UAM_EVENTS } from "@cortex/uam"
import type { EventMetadata } from "../../../../modules/event-store/types"
import { authContextOf } from "../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

function extractMetadata(req: MedusaRequest): EventMetadata {
  return {
    user_id: authContextOf(req)?.actor_id ?? "unknown",
    ip: req.ip ?? "unknown",
    user_agent: req.headers["user-agent"] ?? "unknown",
    correlation_id: req.requestId ?? "unknown",
  }
}

const UpdateRoleSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  approval_limit: z.number().nonnegative().optional(),
  seniority_level: z
    .enum(["junior", "mid", "senior", "lead", "manager", "director"])
    .optional(),
  can_approve_cross_department: z.boolean().optional(),
  can_approve_high_risk: z.boolean().optional(),
  is_active: z.boolean().optional(),
  permissions: z
    .array(
      z.object({
        resource: z.string(),
        action: z.string(),
        conditions: z.record(z.unknown()).optional(),
      }),
    )
    .optional(),
})

/**
 * GET /admin/roles/:id - Get role details with permissions
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const role = await uamService.getRoleWithPermissions(id)
    const userCount = await uamService.getRoleUserCount(id)

    res.json({ role: { ...role, user_count: userCount } })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Role not found", 404)
      return
    }
    throw error
  }
}

/**
 * PUT /admin/roles/:id - Update role
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const body = UpdateRoleSchema.parse(req.body)

    // Check if role exists and is not a system role
    const existing = await uamService.retrieveRole(id)
    if (existing.is_system_role) {
      sendError(res, ApiErrorCode.FORBIDDEN, "Cannot modify system roles", 403)
      return
    }

    // Update role fields
    const updateData: Record<string, unknown> = {}
    if (body.name !== undefined) updateData.name = body.name
    if (body.description !== undefined) updateData.description = body.description
    if (body.approval_limit !== undefined)
      updateData.approval_limit = body.approval_limit
    if (body.seniority_level !== undefined)
      updateData.seniority_level = body.seniority_level
    if (body.can_approve_cross_department !== undefined)
      updateData.can_approve_cross_department =
        body.can_approve_cross_department
    if (body.can_approve_high_risk !== undefined)
      updateData.can_approve_high_risk = body.can_approve_high_risk
    if (body.is_active !== undefined) updateData.is_active = body.is_active

    await withDomainTransaction(req.scope, extractMetadata(req), async (ctx) => {
      if (Object.keys(updateData).length > 0) {
        await uamService.updateRoles({
          selector: { id },
          data: updateData,
        })

        ctx.addEvent({
          aggregateId: id,
          aggregateType: "role",
          eventType: UAM_EVENTS.ROLE_UPDATED,
          payload: { id, changes: updateData },
        })
      }

      // Update permissions if provided
      if (body.permissions !== undefined) {
        await uamService.setRolePermissions(id, body.permissions)

        ctx.addEvent({
          aggregateId: id,
          aggregateType: "role",
          eventType: UAM_EVENTS.ROLE_PERMISSION_UPDATED,
          payload: { id, permissions: body.permissions },
        })
      }
    })

    // Cache invalidation events (fire-and-forget, outside transaction)
    const eventBus = req.scope.resolve(Modules.EVENT_BUS)
    if (body.permissions !== undefined) {
      await eventBus.emit({ name: "role.permission_updated", data: { roleId: id } })
    }
    if (Object.keys(updateData).length > 0) {
      await eventBus.emit({ name: "role.updated", data: { roleId: id } })
    }

    const updated = await uamService.getRoleWithPermissions(id)
    res.json({ role: updated })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}

/**
 * DELETE /admin/roles/:id - Delete role
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const role = await uamService.retrieveRole(id)

    if (role.is_system_role) {
      sendError(res, ApiErrorCode.FORBIDDEN, "Cannot delete system roles", 403)
      return
    }

    const userCount = await uamService.getRoleUserCount(id)
    if (userCount > 0) {
      sendError(res, ApiErrorCode.CONFLICT, `Cannot delete role with ${userCount} assigned user(s). Remove all users first.`, 409)
      return
    }

    await withDomainTransaction(req.scope, extractMetadata(req), async (ctx) => {
      // Delete permissions first
      const perms = await uamService.listRolePermissions({ role_id: id })
      for (const perm of perms) {
        await uamService.deleteRolePermissions(perm.id)
      }

      await uamService.deleteRoles(id)

      ctx.addEvent({
        aggregateId: id,
        aggregateType: "role",
        eventType: UAM_EVENTS.ROLE_DELETED,
        payload: { id, name: role.name },
      })
    })

    // Cache invalidation (fire-and-forget, outside transaction)
    const eventBus = req.scope.resolve(Modules.EVENT_BUS)
    await eventBus.emit({ name: "role.updated", data: { roleId: id } })

    res.status(204).send()
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Role not found", 404)
      return
    }
    throw error
  }
}
