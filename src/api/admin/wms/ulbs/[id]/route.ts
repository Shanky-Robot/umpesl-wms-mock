import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../../lib/api-errors"
import { wmsOf } from "../../_lib"

const UpdateUlbSchema = z.object({
  /** Pending ULBs of a draft Circle only. */
  code: z.string().trim().min(1).max(20).optional(),
  circle_id: z.string().min(1).optional(),
  name: z.string().trim().min(1).optional(),
  name_hi: z.string().trim().nullable().optional(),
})

/** GET /admin/wms/ulbs/:id — a ULB with its DMAs (out of scope: 404). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const wms = wmsOf(req)
  const ulb = await wms.retrieveUlbScoped(req.params.id)
  const [dmas] = await wms.listDmasScoped({ ulb_id: ulb.id }, { take: 200 })
  res.json({ ulb: { ...ulb, dmas } })
}

/** POST /admin/wms/ulbs/:id — rename a ULB, or change a pending one's code or Circle. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = UpdateUlbSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const ulb = await wmsOf(req).updateUlbScoped(req.params.id, parsed.data)
  res.json({ ulb })
}

/** DELETE /admin/wms/ulbs/:id — remove a pending ULB from a draft Circle. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  await wmsOf(req).removeUlbScoped(req.params.id)
  res.json({ id: req.params.id, deleted: true })
}
