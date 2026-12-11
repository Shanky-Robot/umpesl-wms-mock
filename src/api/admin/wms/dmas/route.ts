import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../lib/api-errors"
import { PageSchema, pickFilters, wmsOf } from "../_lib"

const CreateDmaSchema = z.object({
  ulb_id: z.string().min(1, "ULB is required"),
  code: z.string().trim().min(1, "Code is required"),
  name: z.string().trim().min(1, "Name is required"),
  name_hi: z.string().trim().nullable().optional(),
  description: z.string().nullable().optional(),
})

/** GET /admin/wms/dmas?ulb_id= — DMAs in the user's scope (plus context ancestors). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const page = PageSchema.safeParse(req.query)
  if (!page.success) return sendZodError(res, page.error)
  const [dmas, count] = await wmsOf(req).listDmasScoped(
    pickFilters(req.query, ["ulb_id"]),
    { take: page.data.limit, skip: page.data.offset }
  )
  res.json({ dmas, count, limit: page.data.limit, offset: page.data.offset })
}

/** POST /admin/wms/dmas — create a DMA in an active ULB the user covers. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateDmaSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const dma = await wmsOf(req).createDmaScoped(parsed.data)
  res.status(201).json({ dma })
}
