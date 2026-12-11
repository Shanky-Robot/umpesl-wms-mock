import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { getActorId } from "../../../../../../lib/actor"
import { wmsOf } from "../../../_lib"

/**
 * POST /admin/wms/ulbs/:id/reject — turn down a ULB added to an approved
 * Circle: the addition is removed. Never by the maker.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await wmsOf(req).rejectUlbScoped(req.params.id, getActorId(req))
  res.json({ id: req.params.id, deleted: true })
}
