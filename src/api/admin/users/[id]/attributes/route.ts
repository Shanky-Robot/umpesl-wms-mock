import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendZodError } from "../../../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

const UpdateAttributesSchema = z.object({
  department: z.string().optional(),
  reporting_manager: z.string().optional(),
  seniority_level: z
    .enum(["junior", "mid", "senior", "lead", "manager", "director"])
    .optional(),
  approval_limit_override: z.number().nonnegative().optional(),
  can_approve_cross_department: z.boolean().optional(),
  can_approve_high_risk: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * GET /admin/users/:id/attributes - Get user attributes
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const attrs = await uamService.getOrCreateUserAttributes(id)
    res.json({ attributes: attrs })
  } catch (error) {
    throw error
  }
}

/**
 * PUT /admin/users/:id/attributes - Update user attributes
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const body = UpdateAttributesSchema.parse(req.body)

    // Get or create user attributes
    const existing = await uamService.getOrCreateUserAttributes(id)

    const updateData: Record<string, unknown> = {}
    if (body.department !== undefined) updateData.department = body.department
    if (body.reporting_manager !== undefined)
      updateData.reporting_manager = body.reporting_manager
    if (body.seniority_level !== undefined)
      updateData.seniority_level = body.seniority_level
    if (body.approval_limit_override !== undefined)
      updateData.approval_limit_override = body.approval_limit_override
    if (body.can_approve_cross_department !== undefined)
      updateData.can_approve_cross_department =
        body.can_approve_cross_department
    if (body.can_approve_high_risk !== undefined)
      updateData.can_approve_high_risk = body.can_approve_high_risk
    if (body.metadata !== undefined) updateData.metadata = body.metadata

    const updated = await uamService.updateUserAttributes({
      selector: { id: existing.id },
      data: updateData,
    })

    res.json({ attributes: updated[0] })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
