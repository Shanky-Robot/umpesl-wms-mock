import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { getActorId } from "../../../../lib/actor"
import { wmsOf } from "../_lib"

/**
 * GET /admin/wms/approvals — hierarchy changes waiting for a checker in the
 * user's Project and scope: submitted Circles and ULBs added to approved
 * Circles. `mine: true` marks the caller's own submissions, which they can
 * see but not decide (E-RA-08).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const me = getActorId(req)
  const { circles, ulbs } = await wmsOf(req).listAwaitingApprovalScoped()
  res.json({
    circles: circles.map((c) => ({ ...c, mine: c.submitted_by === me })),
    ulbs: ulbs.map((u) => ({ ...u, mine: u.submitted_by === me })),
  })
}
