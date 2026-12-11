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

const CreateApprovalRequestSchema = z.object({
  requestor_id: z.string().min(1, "Requestor ID is required"),
  requested_group_id: z.string().optional(),
  approver_id: z.string().optional(),
  expiration_date: z.string().datetime().optional(),
  escalation_date: z.string().datetime().optional(),
  entity_type: z.string().min(1, "Entity type is required"),
  entity_id: z.string().min(1, "Entity ID is required"),
  reason: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * GET /admin/approval-requests - List approval requests
 * Supports: requestor_id, approver_id, entity_type, entity_id, status filters + pagination
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const params = parseTableQuery(req)

  const { requests, count } = await uamService.getApprovalRequests({
    requestor_id: params.filters.requestor_id as string | undefined,
    approver_id: params.filters.approver_id as string | undefined,
    requested_group_id: params.filters.requested_group_id as string | undefined,
    entity_type: params.filters.entity_type as string | undefined,
    entity_id: params.filters.entity_id as string | undefined,
    status: params.filters.status as string | undefined,
    from: params.filters.from as string | undefined,
    to: params.filters.to as string | undefined,
    limit: params.take,
    offset: params.skip,
  })

  res.json(buildPaginationResponse(requests, count, params))
}

/**
 * POST /admin/approval-requests - Create a new approval request
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const body = CreateApprovalRequestSchema.parse(req.body)
    const authUser = authContextOf(req)
    const actorId = authUser?.actor_id || "system"

    const request = await uamService.createApprovalRequest({
      requestor_id: body.requestor_id,
      requested_group_id: body.requested_group_id,
      approver_id: body.approver_id,
      expiration_date: body.expiration_date ? new Date(body.expiration_date) : undefined,
      escalation_date: body.escalation_date ? new Date(body.escalation_date) : undefined,
      entity_type: body.entity_type,
      entity_id: body.entity_id,
      reason: body.reason,
      created_by: actorId,
      metadata: body.metadata,
    })

    res.status(201).json({ approval_request: request })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
