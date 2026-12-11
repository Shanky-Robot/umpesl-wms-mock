import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import {
  parseTableQuery,
  buildPaginationResponse,
} from "../shared/pagination"
import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { authContextOf } from "../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const CreateRoleSchema = z.object({
  name: z.string().min(1, "Role name is required"),
  description: z.string().optional(),
  approval_limit: z.number().nonnegative().optional().default(0),
  seniority_level: z
    .enum(["junior", "mid", "senior", "lead", "manager", "director"])
    .optional()
    .default("junior"),
  can_approve_cross_department: z.boolean().optional().default(false),
  can_approve_high_risk: z.boolean().optional().default(false),
  permissions: z
    .array(
      z.object({
        resource: z.string(),
        action: z.string(),
        conditions: z.record(z.unknown()).optional(),
      }),
    )
    .optional()
    .default([]),
})

/**
 * GET /admin/roles - List all roles
 * Supports: search, sort, filter_is_active, filter_seniority_level, page, pageSize
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const params = parseTableQuery(req)

    const filters: Record<string, unknown> = {}

    // Apply filters
    if (params.filters.is_active !== undefined) {
      filters.is_active = params.filters.is_active
    }
    if (params.filters.seniority_level) {
      filters.seniority_level = params.filters.seniority_level
    }

    // Apply search (name or description)
    if (params.search) {
      filters.$or = [
        { name: { $ilike: `%${params.search}%` } },
        { description: { $ilike: `%${params.search}%` } },
      ]
    }

    // Build sort order
    const order: Record<string, string> = {}
    if (params.sortBy) {
      order[params.sortBy] = params.sortDir || "ASC"
    } else {
      order.name = "ASC"
    }

    const [roles, [, count]] = await Promise.all([
      uamService.listRoles(filters, {
        skip: params.skip,
        take: params.take,
        order,
      }),
      uamService.listAndCountRoles(filters),
    ])

    // Enrich roles with user counts
    const enrichedRoles = await Promise.all(
      (roles || []).map(async (role) => {
        try {
          const userCount = await uamService.getRoleUserCount(role.id)
          return { ...role, user_count: userCount }
        } catch {
          return { ...role, user_count: 0 }
        }
      }),
    )

    res.json(buildPaginationResponse(enrichedRoles, count, params))
  } catch (error) {
    throw error
  }
}

/**
 * POST /admin/roles - Create a new role
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const body = CreateRoleSchema.parse(req.body)

    const authUser = authContextOf(req)
    const createdBy = authUser?.actor_id || "system"

    // Create the role
    const role = await uamService.createRoles({
      name: body.name,
      description: body.description,
      approval_limit: body.approval_limit,
      seniority_level: body.seniority_level,
      can_approve_cross_department: body.can_approve_cross_department,
      can_approve_high_risk: body.can_approve_high_risk,
      is_system_role: false,
      is_active: true,
      created_by: createdBy,
    })

    // Create permissions if provided
    if (body.permissions.length > 0) {
      await uamService.setRolePermissions(role.id, body.permissions)
    }

    const roleWithPerms = await uamService.getRoleWithPermissions(role.id)

    res.status(201).json({ role: roleWithPerms })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    if (
      error instanceof Error &&
      error.message.includes("already exists")
    ) {
      sendError(res, ApiErrorCode.CONFLICT, error.message, 409)
      return
    }
    throw error
  }
}
