import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { authContextOf } from "../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const CreateDelegationSchema = z.object({
  delegate_id: z.string().min(1, "Delegate user ID is required"),
  resource_type: z.string().optional(),
  max_amount: z.number().positive("Max amount must be positive"),
  start_date: z.string().datetime(),
  end_date: z.string().datetime(),
  reason: z.string().optional(),
})

/**
 * GET /admin/delegations - List approval delegations
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const authUser = authContextOf(req)
    const userId = authUser?.actor_id

    // Show delegations where user is either delegator or delegate
    const [delegatedBy, delegatedTo] = await Promise.all([
      uamService.listApprovalDelegations(
        userId ? { delegator_id: userId } : {},
      ),
      uamService.listApprovalDelegations(
        userId ? { delegate_id: userId } : {},
      ),
    ])

    res.json({
      delegated_by_me: delegatedBy,
      delegated_to_me: delegatedTo,
    })
  } catch (error) {
    throw error
  }
}

/**
 * POST /admin/delegations - Create a new approval delegation
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const body = CreateDelegationSchema.parse(req.body)
    const authUser = authContextOf(req)
    const delegatorId = authUser?.actor_id

    if (!delegatorId) {
      sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
      return
    }

    // Validate dates
    const startDate = new Date(body.start_date)
    const endDate = new Date(body.end_date)
    if (endDate <= startDate) {
      sendError(res, ApiErrorCode.VALIDATION_ERROR, "End date must be after start date", 400)
      return
    }

    // Check delegator's own approval limit
    const delegatorAttrs = await uamService.getUserAttributes(delegatorId)
    if (
      delegatorAttrs.approval_limit &&
      body.max_amount > delegatorAttrs.approval_limit
    ) {
      sendError(res, ApiErrorCode.VALIDATION_ERROR, "Cannot delegate more than your own approval limit", 400)
      return
    }

    const delegation = await uamService.createApprovalDelegations({
      delegator_id: delegatorId,
      delegate_id: body.delegate_id,
      resource_type: body.resource_type,
      max_amount: body.max_amount,
      start_date: startDate,
      end_date: endDate,
      reason: body.reason,
      is_active: true,
    })

    res.status(201).json({ delegation })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
