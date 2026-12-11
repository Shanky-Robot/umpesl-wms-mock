import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../lib/api-errors"
import { PageSchema, pickFilters, wmsOf } from "../_lib"

const CreateCircleSchema = z.object({
  code: z.string().trim().min(1, "Code is required").max(20),
  name: z.string().trim().min(1, "Name is required"),
  name_hi: z.string().trim().nullable().optional(),
})

/**
 * GET /admin/wms/circles?status= — Circles of the user's Project in their
 * scope, plus the Circle above a ULB-or-below user (`in_scope: false`).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const page = PageSchema.safeParse(req.query)
  if (!page.success) return sendZodError(res, page.error)
  const [circles, count] = await wmsOf(req).listCirclesScoped(
    pickFilters(req.query, ["status"]),
    { take: page.data.limit, skip: page.data.offset }
  )
  res.json({ circles, count, limit: page.data.limit, offset: page.data.offset })
}

/** POST /admin/wms/circles — set up a draft Circle (whole-Project users). */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateCircleSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const circle = await wmsOf(req).createCircleScoped(parsed.data)
  res.status(201).json({ circle })
}
