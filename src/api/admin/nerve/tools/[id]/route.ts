import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { NERVE_MODULE } from "@cortex/nerve"
import type { NerveModuleService, UpdateDynamicToolInput } from "@cortex/nerve"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"

const ToolFieldSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  required: z.boolean().optional(),
  description: z.string().optional(),
})

const UpdateToolSchema = z
  .object({
    description: z.string().trim().min(1).optional(),
    callbackUrl: z.string().trim().url("Tool callbackUrl must be a valid URL").optional(),
    inputFields: z.array(ToolFieldSchema).min(1).optional(),
    outputFields: z.array(ToolFieldSchema).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required to update the tool",
  })

/**
 * GET /admin/nerve/tools/:id
 * Retrieve a single tool by its ID.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id } = req.params

  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    const tool = await nerve.registry.retrieveTool(id)
    res.json({ tool })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tool not found"
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, message, 404)
  }
}

/**
 * PUT /admin/nerve/tools/:id
 * Update a tool's description, callbackUrl, or field schemas.
 * Agents bound to this tool use the updated config on their next invocation.
 *
 * Body: any subset of { description, callbackUrl, inputFields, outputFields }
 */
export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id } = req.params
  const parsed = UpdateToolSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const updates = parsed.data as UpdateDynamicToolInput

  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    const tool = await nerve.registry.updateTool(id, updates)
    res.json({ tool })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update tool"
    sendError(res, ApiErrorCode.INTERNAL_ERROR, message, 500)
  }
}

/**
 * DELETE /admin/nerve/tools/:id
 * Remove a tool from the registry. Agents that referenced it lose access immediately.
 */
export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id } = req.params

  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    await nerve.registry.deleteTool(id)
    res.json({ id, deleted: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to delete tool"
    sendError(res, ApiErrorCode.INTERNAL_ERROR, message, 500)
  }
}
