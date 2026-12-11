import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { getActorId } from "../../../../lib/actor"
import { sendZodError } from "../../../../lib/api-errors"
import { PageSchema, pickFilters, wmsOf } from "../_lib"

const CreateUlbSchema = z.object({
  circle_id: z.string().min(1, "Circle is required"),
  code: z.string().trim().min(1, "Code is required").max(20),
  name: z.string().trim().min(1, "Name is required"),
  name_hi: z.string().trim().nullable().optional(),
})

/**
 * GET /admin/wms/ulbs?circle_id=&status= — ULBs in the user's scope, plus
 * the ULB above a DMA-or-below user (`in_scope: false`).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const page = PageSchema.safeParse(req.query)
  if (!page.success) return sendZodError(res, page.error)
  const [ulbs, count] = await wmsOf(req).listUlbsScoped(
    pickFilters(req.query, ["circle_id", "status"]),
    { take: page.data.limit, skip: page.data.offset }
  )
  res.json({ ulbs, count, limit: page.data.limit, offset: page.data.offset })
}

/**
 * POST /admin/wms/ulbs — add a ULB to a Circle (whole-Project users). It is
 * pending until its Circle is approved, or — in an already approved Circle —
 * until its own addition is.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateUlbSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const ulb = await wmsOf(req).createUlbScoped(parsed.data, getActorId(req))
  res.status(201).json({ ulb })
}
