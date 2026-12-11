import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { authContextOf } from "../../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const GetQuerySchema = z.object({
  module: z.string().min(1, "Module query parameter is required"),
})

const SetFieldPermissionsSchema = z.object({
  module: z.string().min(1, "Module is required"),
  permissions: z.array(
    z.object({
      field_definition_id: z.string().min(1),
      permission: z.enum(["hidden", "masked", "view", "edit", "full"]),
      mask_config_override: z
        .object({
          type: z.enum(["full", "partial", "hash", "custom"]),
          char: z.string().optional(),
          show_first: z.number().optional(),
          show_last: z.number().optional(),
          custom_mask: z.string().optional(),
        })
        .nullable()
        .optional(),
      reason: z.string().optional(),
    }),
  ),
})

/**
 * GET /admin/roles/:id/field-permissions?module=X
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const { id: roleId } = req.params
    const query = GetQuerySchema.parse(req.query)

    // Verify role exists
    await uamService.retrieveRole(roleId)

    // Get field definitions for the module
    const fieldDefs = await uamService.getFieldDefinitions(query.module)

    // Get role-specific permissions
    const rolePerms = await uamService.getRoleFieldPermissions(
      roleId,
      query.module,
    )

    // Build response: merge defaults with role overrides
    const rolePermMap = new Map<string, (typeof rolePerms)[number]>()
    for (const rp of rolePerms) {
      rolePermMap.set(rp.field_definition_id, rp)
    }

    const permissions = fieldDefs.map((field) => {
      const rolePerm = rolePermMap.get(field.id)
      return {
        field_definition_id: field.id,
        module: field.module,
        field_name: field.field_name,
        display_name: field.display_name,
        category: field.category,
        sensitivity: field.sensitivity,
        default_permission: field.default_permission,
        permission: rolePerm?.permission || null,
        mask_config_override: rolePerm?.mask_config_override || null,
        reason: rolePerm?.reason || null,
        effective_permission: rolePerm?.permission || field.default_permission,
      }
    })

    res.json({ role_id: roleId, module: query.module, permissions })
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

/**
 * PUT /admin/roles/:id/field-permissions - Set field permissions for a role
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const { id: roleId } = req.params
    const body = SetFieldPermissionsSchema.parse(req.body)

    // Verify role exists
    await uamService.retrieveRole(roleId)

    const authUser = authContextOf(req)
    const grantedBy = authUser?.actor_id || "system"

    const created = await uamService.setRoleFieldPermissions(
      roleId,
      body.module,
      body.permissions,
      grantedBy,
    )

    res.json({
      role_id: roleId,
      module: body.module,
      permissions_set: created.length,
    })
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
