import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { getActorId } from "../../../../../../lib/actor"
import { wmsOf } from "../../../_lib"

/**
 * POST /admin/wms/ulbs/:id/approve — approve a ULB added to an approved
 * Circle; it goes live and its Circle is locked. Never by the maker.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const ulb = await wmsOf(req).approveUlbScoped(req.params.id, getActorId(req))
  res.json({ ulb })
}
