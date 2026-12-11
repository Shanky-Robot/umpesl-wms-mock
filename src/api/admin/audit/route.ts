import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendZodError } from "../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

const AuditQuerySchema = z.object({
  user_id: z.string().optional(),
  entity_type: z.string().optional(),
  // Deliberately NO `entity_id` here. One record's history has its own route,
  // `/admin/audit/entities/:kind/:id`. Accepting the parameter on this one
  // would silently ignore it — UAM's AuditTrailQuery has no such field — and a
  // filter that appears to work while doing nothing is worse than an absent one.
  http_method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
  action: z.string().optional(),
  response_status: z.coerce.number().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * GET /admin/audit - Audit trail with filters and pagination.
 *
 * Supports filtering by http_method, entity_type, action, response_status, etc.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const query = AuditQuerySchema.parse(req.query)

    const { logs, count } = await uamService.getAuditTrail(query)

    res.json({
      logs,
      count,
      limit: query.limit,
      offset: query.offset,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
