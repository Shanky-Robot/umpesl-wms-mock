import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../lib/api-errors"
import { nodeFilter, PageSchema, pickFilters, wmsOf } from "../_lib"

const CreateMeterSchema = z.object({
  serial: z.string().trim().min(1, "Serial is required"),
  vendor: z.string().nullable().optional(),
  size: z.string().optional(),
  consumer_id: z.string().nullable().optional(),
  sub_dma_id: z.string().nullable().optional(),
  /** Needed only without a consumer or Sub-DMA. */
  ulb_id: z.string().nullable().optional(),
  installed_at: z.coerce.date().nullable().optional(),
})

/** GET /admin/wms/meters?consumer_id=&sub_dma_id=&status= — meters in the user's scope. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const page = PageSchema.safeParse(req.query)
  if (!page.success) return sendZodError(res, page.error)
  const [meters, count] = await wmsOf(req).listMetersScoped(
    {
      ...pickFilters(req.query, ["consumer_id", "sub_dma_id", "ulb_id", "status"]),
      ...(await nodeFilter(req)),
    },
    { take: page.data.limit, skip: page.data.offset }
  )
  res.json({ meters, count, limit: page.data.limit, offset: page.data.offset })
}

/** POST /admin/wms/meters — register a meter in the user's scope. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateMeterSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const meter = await wmsOf(req).createMeterScoped(parsed.data)
  res.status(201).json({ meter })
}
