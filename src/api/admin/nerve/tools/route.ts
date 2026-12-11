import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { NERVE_MODULE } from "@cortex/nerve"
import type { NerveModuleService, CreateDynamicToolInput } from "@cortex/nerve"
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"

const ToolFieldSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  required: z.boolean().optional(),
  description: z.string().optional(),
})

const CreateToolSchema = z.object({
  id: z.string().trim().min(1, "Tool id is required"),
  description: z.string().trim().min(1, "Tool description is required"),
  callbackUrl: z.string().trim().url("Tool callbackUrl must be a valid URL"),
  inputFields: z.array(ToolFieldSchema).min(1, "At least one inputField is required"),
  outputFields: z.array(ToolFieldSchema).optional(),
})

/**
 * GET /admin/nerve/tools
 * List all HTTP-callback tools registered in nerve-headless.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    const tools = await nerve.registry.listTools()
    res.json({ tools })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to list tools"
    sendError(res, ApiErrorCode.SERVICE_UNAVAILABLE, message, 503)
  }
}

/**
 * POST /admin/nerve/tools
 * Register a new HTTP-callback tool.
 * When an agent invokes this tool, nerve POSTs the input JSON to callbackUrl
 * and returns the JSON response back to the agent.
 *
 * Body:
 *   id           string       Unique tool identifier
 *   description  string       What the tool does (shown to the LLM)
 *   callbackUrl  string       URL nerve will POST to when tool is invoked
 *   inputFields  ToolField[]  { name, type, required?, description? }
 *   outputFields? ToolField[] Schema of the response
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const parsed = CreateToolSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { id, description, callbackUrl, inputFields, outputFields } = parsed.data

  try {
    const nerve = req.scope.resolve<NerveModuleService>(NERVE_MODULE)
    const result = await nerve.registry.createTool({
      id,
      description,
      callbackUrl,
      inputFields: inputFields as CreateDynamicToolInput["inputFields"],
      ...(outputFields && {
        outputFields: outputFields as CreateDynamicToolInput["outputFields"],
      }),
    })
    res.status(201).json({ tool: result })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create tool"
    sendError(res, ApiErrorCode.INTERNAL_ERROR, message, 500)
  }
}
