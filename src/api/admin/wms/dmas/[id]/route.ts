import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../../lib/api-errors"
import { wmsOf } from "../../_lib"

const UpdateDmaSchema = z.object({
  code: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).optional(),
  name_hi: z.string().trim().nullable().optional(),
  description: z.string().nullable().optional(),
})

/** GET /admin/wms/dmas/:id — a DMA with its sub-DMAs (out of scope: 404). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const wms = wmsOf(req)
  const dma = await wms.retrieveDmaScoped(req.params.id)
  const [sub_dmas] = await wms.listSubDmasScoped({ dma_id: dma.id }, { take: 200 })
  res.json({ dma: { ...dma, sub_dmas } })
}

/** POST /admin/wms/dmas/:id — rename a DMA, or change its code while unused. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = UpdateDmaSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const dma = await wmsOf(req).updateDmaScoped(req.params.id, parsed.data)
  res.json({ dma })
}
