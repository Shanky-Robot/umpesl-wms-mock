import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import { LocationType } from "../../../modules/pom/models"

/**
 * Warehouses and stores (F4.1 §4, FR-1/FR-2).
 *
 * A location is a Medusa `stock_location` plus a POM `location_profile` giving
 * it a distribution role. Both are created together here so callers deal with
 * one concept rather than two half-records — a stock location with no profile
 * is invisible to distribution, and a profile with no stock location cannot
 * hold stock.
 */

const CreateLocationSchema = z.object({
  name: z.string().min(1, "Name is required"),
  location_type: z.enum([LocationType.WAREHOUSE, LocationType.STORE]),
  code: z.string().min(1, "Code is required"),
  /** For a store, the warehouse that supplies it. */
  parent_location_id: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
  // NOTE: no `address` yet. Medusa's stock-location address is a typed
  // sub-entity, not a free-form object, and accepting a field the route then
  // ignores is worse than not accepting it. It lands with Route Planning, which
  // is the feature that actually needs a delivery address.
})

const ListQuerySchema = z.object({
  location_type: z
    .enum([LocationType.WAREHOUSE, LocationType.STORE])
    .optional(),
  is_active: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/locations
 * @description List warehouses and stores, optionally filtered by type.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { location_type, is_active, limit, offset } = parsed.data

  const pom = req.scope.resolve(POM_MODULE)
  const stockLocationService = req.scope.resolve(Modules.STOCK_LOCATION)

  const filters: Record<string, unknown> = {}
  if (location_type) filters.location_type = location_type
  if (is_active !== undefined) filters.is_active = is_active

  const [profiles, count] = await pom.listAndCountLocationProfiles(filters, {
    take: limit,
    skip: offset,
  })

  // Join the Medusa side for names/addresses. One bulk read, not one per
  // profile — this list is rendered on every distribution screen.
  const stockLocations = profiles.length
    ? await stockLocationService.listStockLocations({
        id: profiles.map((p: { stock_location_id: string }) => p.stock_location_id),
      })
    : []
  const byId = new Map(
    stockLocations.map((l: { id: string }) => [l.id, l])
  )

  res.json({
    locations: profiles.map((p: Record<string, unknown>) => ({
      ...p,
      stock_location: byId.get(p.stock_location_id as string) ?? null,
    })),
    count,
    limit,
    offset,
  })
}

/**
 * @route POST /admin/locations
 * @description Create a warehouse or store.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateLocationSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const input = parsed.data

  const pom = req.scope.resolve(POM_MODULE)
  const stockLocationService = req.scope.resolve(Modules.STOCK_LOCATION)

  // A store must hang off a warehouse; validate before creating anything so a
  // bad parent does not leave an orphan stock location behind.
  if (input.parent_location_id) {
    const [parent] = await pom.listLocationProfiles({
      stock_location_id: input.parent_location_id,
    })
    if (!parent) {
      return sendError(
        res,
        ApiErrorCode.RESOURCE_NOT_FOUND,
        `Parent location ${input.parent_location_id} not found`,
        404
      )
    }
    if (parent.location_type !== LocationType.WAREHOUSE) {
      return sendError(
        res,
        ApiErrorCode.INVALID_STATE,
        "A location may only be supplied by a warehouse",
        400
      )
    }
  }

  const stockLocation = await stockLocationService.createStockLocations({
    name: input.name,
    metadata: input.metadata,
  })

  const profile = await pom.createLocationProfiles({
    stock_location_id: stockLocation.id,
    location_type: input.location_type,
    code: input.code,
    parent_location_id: input.parent_location_id ?? null,
    metadata: input.metadata ?? null,
  })

  res.status(201).json({
    location: { ...profile, stock_location: stockLocation },
  })
}
