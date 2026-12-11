import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { getActorId } from "../../../../../../lib/actor"
import { wmsOf } from "../../../_lib"

/**
 * POST /admin/wms/circles/:id/approve — approve a submitted Circle: its
 * code, ULB list and each ULB's Circle are locked for good, and its ULBs go
 * live. Never by the maker (E-RA-08).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const circle = await wmsOf(req).approveCircleScoped(req.params.id, getActorId(req))
  res.json({ circle })
}
