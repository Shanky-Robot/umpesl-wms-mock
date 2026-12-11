import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../lib/api-errors"
import { PageSchema, pickFilters, wmsOf } from "../_lib"

const CreateSubDmaSchema = z.object({
  dma_id: z.string().min(1, "DMA is required"),
  code: z.string().trim().min(1, "Code is required"),
  name: z.string().trim().min(1, "Name is required"),
  name_hi: z.string().trim().nullable().optional(),
})

/** GET /admin/wms/sub-dmas?dma_id= — Sub-DMAs in the user's scope. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const page = PageSchema.safeParse(req.query)
  if (!page.success) return sendZodError(res, page.error)
  const [sub_dmas, count] = await wmsOf(req).listSubDmasScoped(
    pickFilters(req.query, ["dma_id", "ulb_id"]),
    { take: page.data.limit, skip: page.data.offset }
  )
  res.json({ sub_dmas, count, limit: page.data.limit, offset: page.data.offset })
}

/** POST /admin/wms/sub-dmas — create a Sub-DMA under a DMA the user can see. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateSubDmaSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const sub_dma = await wmsOf(req).createSubDmaScoped(parsed.data)
  res.status(201).json({ sub_dma })
}
