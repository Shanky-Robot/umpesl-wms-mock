import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { getActorId } from "../../../lib/actor"
import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"

/**
 * Promotion, seasonal and event uplifts (F5.1 FR-7, PA-5).
 *
 * **Forward-looking only.** An override changes what the engine expects, never
 * what it observed. A past promotion is handled on the historical side by
 * excluding those days from averaging — applying an uplift to history instead
 * would raise the baseline for every subsequent week and over-order quietly for
 * months.
 */

const OverrideSchema = z
  .object({
    inventory_item_id: z.string().min(1, "Item is required"),
    /** Omit for a national promotion — null means every location, not none. */
    location_scope: z.array(z.string()).nullable().optional(),
    date_from: z.coerce.date(),
    date_to: z.coerce.date(),
    /** e.g. 2.5 for two and a half times normal. Stored as basis points. */
    multiplier: z.number().positive().optional(),
    absolute_delta: z.number().optional(),
    reason: z.string().min(1, "A reason is required"),
  })
  .refine((data) => data.multiplier !== undefined || data.absolute_delta !== undefined, {
    message: "Provide either a multiplier or an absolute uplift",
  })
  .refine((data) => data.date_to >= data.date_from, {
    message: "The end date cannot precede the start date",
  })

const ListQuerySchema = z.object({
  inventory_item_id: z.string().optional(),
  /** Overrides overlapping this date; the common question is "what's live?". */
  active_on: z.coerce.date().optional(),
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/demand-overrides
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { inventory_item_id, active_on, limit, offset } = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (inventory_item_id) filters.inventory_item_id = inventory_item_id
  if (active_on) {
    filters.date_from = { $lte: active_on }
    filters.date_to = { $gte: active_on }
  }

  const [overrides, count] = await pom.listAndCountDemandOverrides(filters, {
    take: limit,
    skip: offset,
    order: { date_from: "DESC" },
  })

  res.json({
    demand_overrides: overrides,
    count,
    limit,
    offset,
  })
}

/**
 * @route POST /admin/demand-overrides
 * @description Declare an expected change in demand over a date range.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = OverrideSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  // Two overlapping multipliers on one item would compound in an order nobody
  // defined. Refusing is better than picking one silently.
  const overlapping = await pom.listDemandOverrides({
    inventory_item_id: body.inventory_item_id,
    date_from: { $lte: body.date_to },
    date_to: { $gte: body.date_from },
  })
  if (overlapping.length > 0) {
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      `An override already covers part of that range for this item (${overlapping[0].reason})`
    )
  }

  const override = await pom.createDemandOverrides({
    inventory_item_id: body.inventory_item_id,
    // Wrapped rather than a bare array: a JSON column types as an object, and
    // a named key says what the ids are without the reader guessing.
    location_scope: body.location_scope
      ? { location_ids: body.location_scope }
      : null,
    date_from: body.date_from,
    date_to: body.date_to,
    // Basis points: the column is an integer, so 2.5 would truncate to 2 and
    // silently under-apply the uplift by 20%.
    multiplier_bps:
      body.multiplier === undefined ? null : Math.round(body.multiplier * 100),
    absolute_delta: body.absolute_delta ?? null,
    reason: body.reason,
    created_by: getActorId(req),
  })

  res.status(201).json({
    demand_override: Array.isArray(override) ? override[0] : override,
  })
}

/**
 * @route DELETE /admin/demand-overrides?id=…
 * @description Withdraw an override.
 *
 * Soft-deleted, like the rest of the module: an override that shaped a past
 * order is part of the explanation for that order's quantity.
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const parsed = z.object({ id: z.string().min(1) }).safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve(POM_MODULE)
  await pom.deleteDemandOverrides(parsed.data.id)

  res.json({ id: parsed.data.id, object: "demand_override", deleted: true })
}
