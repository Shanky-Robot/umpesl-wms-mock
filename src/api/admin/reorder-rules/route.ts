import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"

/**
 * Replenishment policy per item per location (F4.1 §3.9, FR-24).
 *
 * Rules may be written against a store, but only warehouse rules are evaluated
 * today (§4.1) — accepting them now means store replenishment later needs no
 * migration, and it lets the data be captured while the feature is scoped out.
 */

const RuleSchema = z.object({
  inventory_item_id: z.string().min(1, "Item is required"),
  location_id: z.string().min(1, "Location is required"),
  min_quantity: z.number().nonnegative(),
  max_quantity: z.number().positive("Order-up-to level must be positive"),
  /** A QUANTITY held back, not a duration (§4.1 C-1). */
  safety_stock: z.number().nonnegative().optional().default(0),
  /** When set, overrides the days-of-cover calculation (§4.1 C-3). */
  reorder_point: z.number().nonnegative().nullable().optional(),
  preferred_vendor_id: z.string().nullable().optional(),
  review_period_days: z.number().int().positive().optional().default(1),
  consumption_window_days: z.number().int().positive().optional().default(30),
  is_active: z.boolean().optional().default(true),
  metadata: z.record(z.unknown()).optional(),
})

const ListQuerySchema = z.object({
  inventory_item_id: z.string().optional(),
  location_id: z.string().optional(),
  is_active: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/reorder-rules
 * @description List replenishment rules.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { inventory_item_id, location_id, is_active, limit, offset } =
    parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (inventory_item_id) filters.inventory_item_id = inventory_item_id
  if (location_id) filters.location_id = location_id
  if (is_active !== undefined) filters.is_active = is_active

  const [reorderRules, count] = await pom.listAndCountReorderRules(filters, {
    take: limit,
    skip: offset,
  })

  res.json({ reorder_rules: reorderRules, count, limit, offset })
}

/**
 * @route POST /admin/reorder-rules
 * @description Create or replace the rule for an item at a location.
 *
 * One rule per item per location, so a repeat POST updates rather than
 * conflicting: a buyer adjusting a max quantity should not have to know whether
 * a rule already exists.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = RuleSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  if (body.min_quantity > body.max_quantity) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "min_quantity cannot exceed max_quantity"
    )
  }

  const pom = req.scope.resolve(POM_MODULE)

  const [existing] = await pom.listReorderRules({
    inventory_item_id: body.inventory_item_id,
    location_id: body.location_id,
  })

  const rule = existing
    ? await pom.updateReorderRules({ id: existing.id, ...body })
    : await pom.createReorderRules(body)

  const saved = Array.isArray(rule) ? rule[0] : rule

  res.status(existing ? 200 : 201).json({ reorder_rule: saved })
}
