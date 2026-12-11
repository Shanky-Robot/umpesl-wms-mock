import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendZodError } from "../../../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

const QuerySchema = z.object({
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * GET /admin/audit/users/:id - User-specific audit trail with stats
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const userId = req.params.id
    const query = QuerySchema.parse(req.query)

    const result = await uamService.getUserAuditTrail(
      userId,
      query.limit,
      query.offset,
    )

    res.json({
      logs: result.logs,
      count: result.count,
      stats: result.stats,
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
