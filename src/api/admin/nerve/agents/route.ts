import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { NERVE_MODULE } from "@cortex/nerve"
import type { NerveModuleService } from "@cortex/nerve"
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"

const CreateAgentSchema = z.object({
  id: z.string().trim().min(1, "Agent id is required"),
  name: z.string().trim().min(1, "Agent name is required"),
  instructions: z.string().trim().min(1, "Agent instructions are required"),
  model: z.string().trim().min(1).optional(),
  toolIds: z.array(z.string().min(1)).optional(),
})

/**
 * GET /admin/nerve/agents
 * List all dynamic agents registered in nerve-headless.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    const agents = await nerve.registry.listAgents()
    res.json({ agents })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to list agents"
    sendError(res, ApiErrorCode.SERVICE_UNAVAILABLE, message, 503)
  }
}

/**
 * POST /admin/nerve/agents
 * Create a new dynamic agent in nerve-headless. Available immediately — no restart needed.
 *
 * Body:
 *   id           string    Unique identifier (used in the generate URL)
 *   name         string    Human-readable name
 *   instructions string    System prompt / agent behaviour
 *   model?       string    LLM model ID (defaults to server config)
 *   toolIds?     string[]  IDs of dynamic tools to bind
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const parsed = CreateAgentSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { id, name, instructions, model, toolIds } = parsed.data

  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    const result = await nerve.registry.createAgent({
      id,
      name,
      instructions,
      ...(model && { model }),
      ...(toolIds && { toolIds }),
    })
    res.status(201).json({ agent: result })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create agent"
    sendError(res, ApiErrorCode.INTERNAL_ERROR, message, 500)
  }
}
