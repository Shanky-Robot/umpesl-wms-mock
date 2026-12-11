import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { getActorId } from "../../../../../../lib/actor"
import { wmsOf } from "../../../_lib"

/**
 * POST /admin/wms/circles/:id/submit — send a draft Circle and its ULB list
 * for approval. The caller becomes the maker, who cannot approve it.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const circle = await wmsOf(req).submitCircleScoped(req.params.id, getActorId(req))
  res.json({ circle })
}
