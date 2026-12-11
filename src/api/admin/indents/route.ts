import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { getActorId } from "../../../lib/actor"
import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import {
  applyLocationScope,
  resolveLocationScope,
} from "../shared/location-scope"

/**
 * Store → warehouse stock requests (F4.1 §3.4, FR-11…FR-14).
 *
 * The list is scoped to the caller's assigned locations (SC-1): Cerbos lets the
 * caller reach the collection, and the query is narrowed to their locations so
 * pagination and `count` stay correct (see shared/location-scope.ts). An indent
 * is visible from both ends — the store that raised it and its warehouse.
 */

const CreateIndentSchema = z.object({
  store_location_id: z.string().min(1, "Store is required"),
  warehouse_location_id: z.string().min(1, "Warehouse is required"),
  required_by_date: z.coerce.date().optional(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        inventory_item_id: z.string().min(1),
        quantity_requested: z.number().positive("Quantity must be positive"),
        uom: z.string().optional(),
        notes: z.string().optional(),
      })
    )
    .min(1, "An indent needs at least one line"),
})

const ListQuerySchema = z.object({
  store_location_id: z.string().optional(),
  warehouse_location_id: z.string().optional(),
  status: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/indents
 * @description List indents, most recently requested first.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { store_location_id, warehouse_location_id, status, limit, offset } =
    parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (store_location_id) filters.store_location_id = store_location_id
  if (warehouse_location_id) {
    filters.warehouse_location_id = warehouse_location_id
  }
  if (status) filters.status = status

  const scope = await resolveLocationScope(req, "indent")
  const [indents, count] = await pom.listAndCountIndents(
    applyLocationScope(filters, scope, [
      "store_location_id",
      "warehouse_location_id",
    ]),
    {
      take: limit,
      skip: offset,
      order: { requested_date: "DESC" },
    }
  )

  res.json({ indents, count, limit, offset })
}

/**
 * @route POST /admin/indents
 * @description Raise an indent. Created as a draft — submitting is a separate,
 * separately grantable act (FR-12, SC-5).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateIndentSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve(POM_MODULE)

  const indent = await pom.createIndentWithLines({
    ...parsed.data,
    requested_by: getActorId(req),
  })

  res.status(201).json({ indent })
}
