import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"
import { authContextOf } from "../../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

/**
 * POST /admin/roles/:id/duplicate
 * Duplicate a role with its permissions
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    // Get the source role with permissions
    const source = await uamService.getRoleWithPermissions(id)

    // Generate a unique name
    let newName = `${source.name} (Copy)`
    let suffix = 1
    while (true) {
      try {
        await uamService.listRoles({ name: newName })
        const existing = await uamService.listRoles({ name: newName })
        if (existing.length === 0) break
        suffix++
        newName = `${source.name} (Copy ${suffix})`
      } catch {
        break
      }
    }

    const authUser = authContextOf(req)
    const createdBy = authUser?.actor_id || "system"

    // Create the duplicate role
    const newRole = await uamService.createRoles({
      name: newName,
      description: source.description,
      approval_limit: source.approval_limit,
      seniority_level: source.seniority_level,
      can_approve_cross_department: source.can_approve_cross_department,
      can_approve_high_risk: source.can_approve_high_risk,
      is_system_role: false,
      is_active: true,
      created_by: createdBy,
    })

    // Copy permissions
    if (source.permissions && source.permissions.length > 0) {
      const permissionsData = source.permissions.map((p) => ({
        resource: p.resource,
        action: p.action,
        conditions: p.conditions || undefined,
      }))
      await uamService.setRolePermissions(newRole.id, permissionsData)
    }

    const result = await uamService.getRoleWithPermissions(newRole.id)
    res.status(201).json({ role: result })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Source role not found", 404)
      return
    }
    throw error
  }
}
