import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../lib/api-errors"
import { ConsumerCategory } from "../../../../modules/wms"
import { nodeFilter, PageSchema, pickFilters, wmsOf } from "../_lib"

const CreateConsumerSchema = z.object({
  consumer_number: z.string().trim().min(1, "Consumer number is required"),
  name: z.string().trim().min(1, "Name is required"),
  category: z.nativeEnum(ConsumerCategory).optional(),
  address: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  sub_dma_id: z.string().nullable().optional(),
  /** Without a Sub-DMA, the ULB the consumer sits in until placed. */
  ulb_id: z.string().nullable().optional(),
})

/**
 * GET /admin/wms/consumers?node_id=&sub_dma_id=&ulb_id=&category=&status= —
 * consumers in the user's scope (`node_id`: under that Circle / ULB / DMA /
 * Sub-DMA).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const page = PageSchema.safeParse(req.query)
  if (!page.success) return sendZodError(res, page.error)
  const [consumers, count] = await wmsOf(req).listConsumersScoped(
    {
      ...pickFilters(req.query, ["sub_dma_id", "ulb_id", "category", "status"]),
      ...(await nodeFilter(req)),
    },
    { take: page.data.limit, skip: page.data.offset }
  )
  res.json({ consumers, count, limit: page.data.limit, offset: page.data.offset })
}

/** POST /admin/wms/consumers — register a consumer in the user's scope. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateConsumerSchema.safeParse(req.body)
  if (!parsed.success) return sendZodError(res, parsed.error)
  const consumer = await wmsOf(req).createConsumerScoped(parsed.data)
  res.status(201).json({ consumer })
}
