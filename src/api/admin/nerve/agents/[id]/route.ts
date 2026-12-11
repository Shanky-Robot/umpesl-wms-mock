import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { NERVE_MODULE } from "@cortex/nerve"
import type { NerveModuleService, UpdateDynamicAgentInput } from "@cortex/nerve"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"

const UpdateAgentSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    instructions: z.string().trim().min(1).optional(),
    model: z.string().trim().min(1).optional(),
    toolIds: z.array(z.string().min(1)).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required to update the agent",
  })

/**
 * GET /admin/nerve/agents/:id
 * Retrieve a single dynamic agent by its ID.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id } = req.params

  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    const agent = await nerve.registry.retrieveAgent(id)
    res.json({ agent })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Agent not found"
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, message, 404)
  }
}

/**
 * PUT /admin/nerve/agents/:id
 * Update an existing agent. Re-registers with Mastra immediately.
 *
 * Body: any subset of { name, instructions, model, toolIds }
 */
export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id } = req.params
  const parsed = UpdateAgentSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const updates = parsed.data as UpdateDynamicAgentInput

  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    const agent = await nerve.registry.updateAgent(id, updates)
    res.json({ agent })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update agent"
    sendError(res, ApiErrorCode.INTERNAL_ERROR, message, 500)
  }
}

/**
 * DELETE /admin/nerve/agents/:id
 * Remove an agent from the registry and database.
 */
export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id } = req.params

  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    await nerve.registry.deleteAgent(id)
    res.json({ id, deleted: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to delete agent"
    sendError(res, ApiErrorCode.INTERNAL_ERROR, message, 500)
  }
}
