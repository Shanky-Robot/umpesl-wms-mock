import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import {
  parseTableQuery,
  buildPaginationResponse,
} from "../shared/pagination"
import { sendZodError } from "../../../lib/api-errors"
import { authContextOf } from "../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const CreateApprovalPermissionSchema = z.object({
  role_id: z.string().optional(),
  user_id: z.string().optional(),
  module: z.string().min(1, "Module is required"),
  entity_type: z.string().min(1, "Entity type is required"),
  approval_limit: z.number().nonnegative().optional().default(0),
  can_approve_cross_department: z.boolean().optional().default(false),
  can_approve_high_risk: z.boolean().optional().default(false),
  conditions: z.record(z.unknown()).optional().default({}),
  granted_by: z.string().optional(),
  expires_at: z.string().datetime().optional(),
  metadata: z.record(z.unknown()).optional(),
}).refine(
  (data) => data.role_id || data.user_id,
  { message: "Either role_id or user_id must be provided" },
)

/**
 * GET /admin/approval-permissions - List approval permissions
 * Supports: role_id, user_id, module, entity_type filters + pagination
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const params = parseTableQuery(req)

  const filters: Record<string, unknown> = {}
  if (params.filters.role_id) filters.role_id = params.filters.role_id
  if (params.filters.user_id) filters.user_id = params.filters.user_id
  if (params.filters.module) filters.module = params.filters.module
  if (params.filters.entity_type) filters.entity_type = params.filters.entity_type
  if (params.filters.is_active !== undefined) filters.is_active = params.filters.is_active

  const [permissions, [, count]] = await Promise.all([
    uamService.listApprovalPermissions(filters, {
      skip: params.skip,
      take: params.take,
      order: { module: "ASC", entity_type: "ASC" },
    }),
    uamService.listAndCountApprovalPermissions(filters),
  ])

  res.json(buildPaginationResponse(permissions, count, params))
}

/**
 * POST /admin/approval-permissions - Create a new approval permission
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const body = CreateApprovalPermissionSchema.parse(req.body)
    const authUser = authContextOf(req)
    const actorId = authUser?.actor_id || "system"

    const permission = await uamService.createApprovalPermissions({
      role_id: body.role_id || null,
      user_id: body.user_id || null,
      module: body.module,
      entity_type: body.entity_type,
      approval_limit: body.approval_limit,
      can_approve_cross_department: body.can_approve_cross_department,
      can_approve_high_risk: body.can_approve_high_risk,
      conditions: body.conditions,
      granted_by: body.granted_by || actorId,
      expires_at: body.expires_at ? new Date(body.expires_at) : null,
      is_active: true,
      created_by: actorId,
      metadata: body.metadata || null,
    })

    res.status(201).json({ approval_permission: permission })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
