import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { getActorId } from "../../../../../../lib/actor"
import { sendZodError } from "../../../../../../lib/api-errors"
import { RejectSchema, wmsOf } from "../../../_lib"

/**
 * POST /admin/wms/circles/:id/reject `{ reason }` — send a submitted Circle
 * back to draft with the checker's reason. Never by the maker.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = RejectSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const circle = await wmsOf(req).rejectCircleScoped(
    req.params.id,
    getActorId(req),
    parsed.data.reason
  )
  res.json({ circle })
}
