import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../../lib/api-errors"
import { ConsumerCategory, ConsumerStatus } from "../../../../../modules/wms"
import { wmsOf } from "../../_lib"

const UpdateConsumerSchema = z.object({
  name: z.string().trim().min(1).optional(),
  category: z.nativeEnum(ConsumerCategory).optional(),
  status: z.nativeEnum(ConsumerStatus).optional(),
  address: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  sub_dma_id: z.string().nullable().optional(),
})

/** GET /admin/wms/consumers/:id — a consumer with their meters (out of scope: 404). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const wms = wmsOf(req)
  const consumer = await wms.retrieveConsumerScoped(req.params.id)
  const [meters] = await wms.listMetersScoped({ consumer_id: consumer.id }, { take: 50 })
  res.json({ consumer: { ...consumer, meters } })
}

/** POST /admin/wms/consumers/:id — update a consumer. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = UpdateConsumerSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const consumer = await wmsOf(req).updateConsumerScoped(req.params.id, parsed.data)
  res.json({ consumer })
}
