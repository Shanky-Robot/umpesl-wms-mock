import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../../lib/api-errors"
import { wmsOf } from "../../_lib"

const UpdateCircleSchema = z.object({
  /** Draft Circles only — locked on approval. */
  code: z.string().trim().min(1).max(20).optional(),
  name: z.string().trim().min(1).optional(),
  name_hi: z.string().trim().nullable().optional(),
})

/** GET /admin/wms/circles/:id — a Circle with its ULBs (out of scope: 404). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const wms = wmsOf(req)
  const circle = await wms.retrieveCircleScoped(req.params.id)
  const [ulbs] = await wms.listUlbsScoped({ circle_id: circle.id }, { take: 200 })
  res.json({ circle: { ...circle, ulbs } })
}

/** POST /admin/wms/circles/:id — rename a Circle, or change a draft's code. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = UpdateCircleSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const circle = await wmsOf(req).updateCircleScoped(req.params.id, parsed.data)
  res.json({ circle })
}

/** DELETE /admin/wms/circles/:id — discard a draft Circle and its ULBs. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  await wmsOf(req).discardCircleScoped(req.params.id)
  res.json({ id: req.params.id, deleted: true })
}
