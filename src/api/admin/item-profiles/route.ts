import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import { AbcClass, StorageClass } from "../../../modules/pom/models/item-profile"

/**
 * Replenishment attributes for an item (F5.1 §3.5).
 *
 * The item itself is a Medusa `inventory_item`; this holds what POM needs to
 * replenish it — shelf life, storage class, service level — without forking a
 * framework model. Same pattern as `location_profile`.
 *
 * **POST upserts on `inventory_item_id`.** Registering a product is two calls
 * from the UI (create the item, then set its profile), and a repeat of the
 * second must not conflict. An item that gained a profile and then had it
 * edited is the same fact as one profiled correctly first time.
 */

const ProfileSchema = z.object({
  inventory_item_id: z.string().min(1, "Item is required"),
  is_perishable: z.boolean().optional().default(false),
  shelf_life_days: z.number().int().positive().nullable().optional(),
  min_residual_shelf_life_days: z.number().int().nonnegative().nullable().optional(),
  storage_class: z.enum([
    StorageClass.AMBIENT,
    StorageClass.CHILLED,
    StorageClass.FROZEN,
    StorageClass.HAZARDOUS,
  ]).optional(),
  /** WHOLE PERCENTAGE POINTS — 95 means 95%. See the model for why. */
  service_level_percent: z.number().int().min(50).max(100).nullable().optional(),
  abc_class: z.enum([AbcClass.A, AbcClass.B, AbcClass.C]).nullable().optional(),
  metadata: z.record(z.unknown()).optional(),
})

const ListQuerySchema = z.object({
  inventory_item_id: z.string().optional(),
  abc_class: z.string().optional(),
  is_perishable: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  limit: z.coerce.number().positive().max(1000).optional().default(200),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/item-profiles
 * @description Replenishment attributes, for joining to a catalogue list.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { inventory_item_id, abc_class, is_perishable, limit, offset } =
    parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (inventory_item_id) filters.inventory_item_id = inventory_item_id
  if (abc_class) filters.abc_class = abc_class
  if (is_perishable !== undefined) filters.is_perishable = is_perishable

  const [profiles, count] = await pom.listAndCountItemProfiles(filters, {
    take: limit,
    skip: offset,
  })

  res.json({ item_profiles: profiles, count, limit, offset })
}

/**
 * @route POST /admin/item-profiles
 * @description Set or update an item's replenishment attributes.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ProfileSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const [existing] = await pom.listItemProfiles({
    inventory_item_id: body.inventory_item_id,
  })

  const saved = existing
    ? await pom.updateItemProfiles({ id: existing.id, ...body })
    : await pom.createItemProfiles(body)

  res.status(existing ? 200 : 201).json({
    item_profile: Array.isArray(saved) ? saved[0] : saved,
  })
}
