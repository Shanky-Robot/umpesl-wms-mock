import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"

/**
 * A product's packaging ladder (F6.1).
 *
 * Filtered by product rather than nested under `/admin/products/:id` because the
 * product itself is a stock Medusa resource — nesting under it would mean
 * extending a framework route, and the ladder is POM's data, not Medusa's.
 *
 * POST upserts on `(inventory_item_id, packaging_unit_id)`. Setting up a ladder is a
 * sequence of calls from the stepper UI, and re-sending a rung the user edited
 * must not conflict. All four invariants are enforced in the service, which
 * validates the whole resulting ladder rather than the incoming row — I2 and I3
 * are properties of the set and cannot be judged from one rung alone.
 */

const RungSchema = z.object({
  id: z.string().optional(),
  inventory_item_id: z.string().min(1, "Product is required"),
  packaging_unit_id: z.string().min(1, "Unit is required"),
  tier: z.number().int().positive("Tier starts at 1"),
  conversion_factor: z
    .number()
    .int()
    .positive("A pack must hold at least one base unit"),
  is_default_sales_unit: z.boolean().optional(),
  gtin: z.string().max(14).nullable().optional(),
  metadata: z.record(z.unknown()).optional(),
})

const ListQuerySchema = z
  .object({
    inventory_item_id: z.string().min(1).optional(),
    /**
     * Comma-separated. A stock or catalogue list needs the ladder for every row
     * it is about to render, and one request per row turns a 25-row page into
     * 25 round trips.
     */
    inventory_item_ids: z.string().min(1).optional(),
    is_active: z
      .enum(["true", "false"])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === "true")),
  })
  .refine((value) => value.inventory_item_id || value.inventory_item_ids, {
    message: "inventory_item_id or inventory_item_ids is required",
  })

/**
 * @route GET /admin/product-packaging?inventory_item_id=… | ?inventory_item_ids=a,b,c
 * @description Ladders in tier order, with unit details resolved.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { inventory_item_id, inventory_item_ids, is_active } = parsed.data

  const ids = inventory_item_ids
    ? inventory_item_ids.split(",").map((id) => id.trim()).filter(Boolean)
    : [inventory_item_id as string]

  const pom = req.scope.resolve(POM_MODULE)
  const rungs = await pom.getPackagingLadders(ids)

  const visible =
    is_active === undefined
      ? rungs
      : rungs.filter((rung) => Boolean(rung.is_active) === is_active)

  // The unit code is what the stepper labels each rung with; returning ids alone
  // would force the client into a second round trip on every render.
  const units = await pom.listPackagingUnits({
    id: visible.map((rung) => rung.packaging_unit_id),
  })
  const byId = new Map(units.map((unit) => [unit.id as string, unit]))

  res.json({
    product_packaging: visible.map((rung) => ({
      ...rung,
      unit: byId.get(rung.packaging_unit_id) ?? null,
    })),
    count: visible.length,
  })
}

/**
 * @route POST /admin/product-packaging
 * @description Add or update a rung. Rejects with 422 on an invariant breach.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = RungSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve(POM_MODULE)
  const saved = await pom.upsertPackagingRung(parsed.data)

  res.status(parsed.data.id ? 200 : 201).json({
    product_packaging: Array.isArray(saved) ? saved[0] : saved,
  })
}
