import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../../lib/api-errors"
import { wmsOf } from "../../_lib"

const UpdateSubDmaSchema = z.object({
  code: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).optional(),
  name_hi: z.string().trim().nullable().optional(),
})

/** GET /admin/wms/sub-dmas/:id — a Sub-DMA (out of scope: 404). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const sub_dma = await wmsOf(req).retrieveSubDmaScoped(req.params.id)
  res.json({ sub_dma })
}

/** POST /admin/wms/sub-dmas/:id — rename a Sub-DMA, or change its code while unused. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = UpdateSubDmaSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const sub_dma = await wmsOf(req).updateSubDmaScoped(req.params.id, parsed.data)
  res.json({ sub_dma })
}
