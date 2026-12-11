import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendZodError } from "../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

const QuerySchema = z.object({
  user_id: z.string().optional(),
  module: z.string().optional(),
  field_name: z.string().optional(),
  access_granted: z.coerce.boolean().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * GET /admin/field-access-log - Query field access audit log
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const query = QuerySchema.parse(req.query)

    const result = await uamService.getFieldAccessLog(query)

    res.json({
      logs: result.logs,
      count: result.count,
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
