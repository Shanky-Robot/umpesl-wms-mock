import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"

/**
 * Item ↔ vendor sourcing (F4.1 §4, FR-4…FR-7).
 *
 * Unit price is confidential (SC-2) and is stripped for principals without the
 * financial permission by `fieldFilterMiddleware` — the record itself stays
 * readable, because a store user legitimately needs to know an item has a
 * supplier and how long delivery takes.
 */

const CreateVendorItemSchema = z.object({
  vendor_id: z.string().min(1, "Vendor is required"),
  inventory_item_id: z.string().min(1, "Item is required"),
  vendor_sku: z.string().optional(),
  unit_price: z.number().nonnegative("Price must be non-negative"),
  currency: z.string().optional().default("INR"),
  /** Overrides the vendor default when set (FR-6). */
  lead_time_days: z.number().int().positive().optional(),
  min_order_quantity: z.number().int().positive().optional().default(1),
  order_multiple: z.number().int().positive().optional().default(1),
  is_preferred: z.boolean().optional().default(false),
  is_active: z.boolean().optional().default(true),
  metadata: z.record(z.unknown()).optional(),
})

const ListQuerySchema = z.object({
  vendor_id: z.string().optional(),
  inventory_item_id: z.string().optional(),
  is_preferred: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/vendor-items
 * @description List item↔vendor mappings.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { vendor_id, inventory_item_id, is_preferred, limit, offset } =
    parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (vendor_id) filters.vendor_id = vendor_id
  if (inventory_item_id) filters.inventory_item_id = inventory_item_id
  if (is_preferred !== undefined) filters.is_preferred = is_preferred

  const [vendorItems, count] = await pom.listAndCountVendorItems(filters, {
    take: limit,
    skip: offset,
  })

  res.json({ vendor_items: vendorItems, count, limit, offset })
}

/**
 * @route POST /admin/vendor-items
 * @description Map an item to a vendor with its commercial terms.
 *
 * At most one preferred vendor per item (FR-7). The conflict surfaces as a 409
 * naming the vendor already holding preference, so the caller can unset it
 * rather than guess.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateVendorItemSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve(POM_MODULE)

  try {
    const vendorItem = await pom.upsertVendorItem(parsed.data)
    res.status(201).json({ vendor_item: vendorItem })
  } catch (error) {
    if (
      error instanceof MedusaError &&
      error.type === MedusaError.Types.CONFLICT
    ) {
      return sendError(res, ApiErrorCode.CONFLICT, error.message, 409)
    }
    throw error
  }
}
