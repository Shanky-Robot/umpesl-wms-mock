import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

const UpdateFieldDefinitionSchema = z.object({
  display_name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  field_type: z
    .enum([
      "string",
      "number",
      "boolean",
      "date",
      "datetime",
      "json",
      "array",
      "relation",
    ])
    .optional(),
  sensitivity: z
    .enum(["public", "internal", "confidential", "restricted", "secret"])
    .optional(),
  category: z.string().nullable().optional(),
  default_permission: z
    .enum(["hidden", "masked", "view", "edit", "full"])
    .optional(),
  mask_config: z
    .object({
      type: z.enum(["full", "partial", "hash", "custom"]),
      char: z.string().optional(),
      show_first: z.number().optional(),
      show_last: z.number().optional(),
      custom_mask: z.string().optional(),
    })
    .nullable()
    .optional(),
  is_active: z.boolean().optional(),
  sort_order: z.number().optional(),
})

/**
 * GET /admin/field-definitions/:id
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const { id } = req.params

    const definition = await uamService.retrieveFieldDefinition(id)
    res.json({ definition })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Field definition not found", 404)
      return
    }
    throw error
  }
}

/**
 * PUT /admin/field-definitions/:id
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const { id } = req.params
    const body = UpdateFieldDefinitionSchema.parse(req.body)

    const updated = await uamService.updateFieldDefinitions({
      selector: { id },
      data: body,
    })

    res.json({ definition: Array.isArray(updated) ? updated[0] : updated })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Field definition not found", 404)
      return
    }
    throw error
  }
}

/**
 * DELETE /admin/field-definitions/:id - Soft delete (deactivate)
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const { id } = req.params

    await uamService.updateFieldDefinitions({
      selector: { id },
      data: { is_active: false },
    })

    res.json({ message: "Field definition deactivated" })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Field definition not found", 404)
      return
    }
    throw error
  }
}
