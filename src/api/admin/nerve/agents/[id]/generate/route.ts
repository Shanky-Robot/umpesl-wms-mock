import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../../lib/api-errors"
import { env } from "../../../../../../lib/env"

const GenerateSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant", "system"]),
        content: z.string().min(1),
      })
    )
    .min(1, "messages array is required"),
  threadId: z.string().min(1).optional(),
  resourceId: z.string().min(1).optional(),
})

/**
 * POST /admin/nerve/agents/:id/generate
 * Invoke a dynamic agent via the Mastra generate endpoint.
 *
 * Body:
 *   messages    { role: "user"|"assistant"|"system", content: string }[]
 *   threadId?   string   Pass to maintain conversation memory across calls
 *   resourceId? string   Scope memory to a specific resource (e.g. user ID)
 *
 * Response: Mastra generate response — { text, toolResults, usage }
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id } = req.params
  const parsed = GenerateSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { messages, threadId, resourceId } = parsed.data

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  }
  if (env.NERVE_API_KEY) {
    headers["Authorization"] = `Bearer ${env.NERVE_API_KEY}`
  }

  try {
    const upstream = await fetch(
      `${env.NERVE_URL.replace(/\/$/, "")}/api/agents/${id}/generate`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages,
          ...(threadId && { threadId }),
          ...(resourceId && { resourceId }),
        }),
      }
    )

    if (!upstream.ok) {
      let message: string
      try {
        const json: unknown = await upstream.json()
        message =
          typeof json === "object" && json !== null && "error" in json
            ? String((json as { error: unknown }).error)
            : JSON.stringify(json)
      } catch {
        message = await upstream.text()
      }
      // Map the upstream status class to the correct standardized code.
      const code =
        upstream.status === 404
          ? ApiErrorCode.RESOURCE_NOT_FOUND
          : upstream.status >= 500
            ? ApiErrorCode.SERVICE_UNAVAILABLE
            : ApiErrorCode.VALIDATION_ERROR
      return sendError(res, code, message, upstream.status)
    }

    const result = await upstream.json()
    res.json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to reach nerve server"
    sendError(res, ApiErrorCode.SERVICE_UNAVAILABLE, message, 503)
  }
}
