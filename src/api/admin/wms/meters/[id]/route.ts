import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../../lib/api-errors"
import { MeterStatus } from "../../../../../modules/wms"
import { wmsOf } from "../../_lib"

const UpdateMeterSchema = z.object({
  vendor: z.string().nullable().optional(),
  size: z.string().optional(),
  status: z.nativeEnum(MeterStatus).optional(),
  consumer_id: z.string().nullable().optional(),
  sub_dma_id: z.string().nullable().optional(),
})

/** GET /admin/wms/meters/:id — a meter (out of scope: 404). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const meter = await wmsOf(req).retrieveMeterScoped(req.params.id)
  res.json({ meter })
}

/** POST /admin/wms/meters/:id — update a meter (status, links, vendor details). */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = UpdateMeterSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const meter = await wmsOf(req).updateMeterScoped(req.params.id, parsed.data)
  res.json({ meter })
}
