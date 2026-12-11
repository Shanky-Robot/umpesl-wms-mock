import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { withDomainTransaction } from "../../../../../lib/with-domain-transaction"
import { UAM_EVENTS } from "@cortex/uam"
import type { EventMetadata } from "../../../../../modules/event-store/types"
import { authContextOf } from "../../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

function extractMetadata(req: MedusaRequest): EventMetadata {
  return {
    user_id: authContextOf(req)?.actor_id ?? "unknown",
    ip: req.ip ?? "unknown",
    user_agent: req.headers["user-agent"] ?? "unknown",
    correlation_id: req.requestId ?? "unknown",
  }
}

const AssignUserSchema = z.object({
  user_id: z.string().min(1, "User ID is required"),
  custom_approval_limit: z.number().nonnegative().optional(),
  department_override: z.string().optional(),
  expires_at: z.string().datetime().optional(),
})

/**
 * GET /admin/roles/:id/users - Get users assigned to this role
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const userRoles = await uamService.listUserRoles({ role_id: id })
    res.json({ users: userRoles })
  } catch (error) {
    throw error
  }
}

/**
 * POST /admin/roles/:id/users - Assign a user to this role
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const body = AssignUserSchema.parse(req.body)
    const authUser = authContextOf(req)
    const assignedBy = authUser?.actor_id || "system"

    // Check role exists
    await uamService.retrieveRole(id)

    // Check if already assigned
    const existing = await uamService.listUserRoles({
      user_id: body.user_id,
      role_id: id,
    })

    if (existing.length > 0) {
      sendError(res, ApiErrorCode.CONFLICT, "User already has this role", 409)
      return
    }

    const assignment = await withDomainTransaction(req.scope, extractMetadata(req), async (ctx) => {
      const result = await uamService.createUserRoles({
        user_id: body.user_id,
        role_id: id,
        assigned_by: assignedBy,
        custom_approval_limit: body.custom_approval_limit,
        department_override: body.department_override,
        expires_at: body.expires_at ? new Date(body.expires_at) : null,
      })

      ctx.addEvent({
        aggregateId: body.user_id,
        aggregateType: "user_role",
        eventType: UAM_EVENTS.USER_ROLE_ASSIGNED,
        payload: { user_id: body.user_id, role_id: id, assigned_by: assignedBy },
      })

      return result
    })

    // Cache invalidation (fire-and-forget, outside transaction)
    const eventBus = req.scope.resolve(Modules.EVENT_BUS)
    await eventBus.emit({ name: "user.role_updated", data: { userId: body.user_id } })

    res.status(201).json({ assignment })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}

/**
 * DELETE /admin/roles/:id/users - Remove a user from this role
 * Body: { user_id: string }
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const { user_id } = req.body as { user_id: string }
    if (!user_id) {
      sendError(res, ApiErrorCode.VALIDATION_ERROR, "user_id is required", 400)
      return
    }

    const existing = await uamService.listUserRoles({
      user_id,
      role_id: id,
    })

    if (existing.length === 0) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "User does not have this role", 404)
      return
    }

    await withDomainTransaction(req.scope, extractMetadata(req), async (ctx) => {
      await uamService.deleteUserRoles(existing[0].id)

      ctx.addEvent({
        aggregateId: user_id,
        aggregateType: "user_role",
        eventType: UAM_EVENTS.USER_ROLE_REVOKED,
        payload: { user_id, role_id: id },
      })
    })

    // Cache invalidation (fire-and-forget, outside transaction)
    const eventBus = req.scope.resolve(Modules.EVENT_BUS)
    await eventBus.emit({ name: "user.role_updated", data: { userId: user_id } })

    res.status(204).send()
  } catch (error) {
    throw error
  }
}
