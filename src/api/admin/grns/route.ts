import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { getActorId } from "../../../lib/actor"
import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import {
  applyLocationScope,
  resolveLocationScope,
} from "../shared/location-scope"
import { dispatchIndentWorkflow } from "../../../workflows/pom/distribution"

/**
 * Warehouse → store dispatch (F4.1 §3.5, §6.1, FR-14…FR-18).
 *
 * POSTing a GRN *is* the dispatch: the document, the stock movement and the
 * ledger entry are one atomic act, because a GRN that exists without the stock
 * having moved is exactly the inconsistency NFR-1 forbids.
 *
 * `indent_id` is optional — a warehouse may push stock a store never asked for
 * (FR-18), which is how a seasonal allocation reaches the shelf.
 */

const CreateGrnSchema = z.object({
  indent_id: z.string().optional(),
  /** Required only for a push; a dispatch takes them from the indent. */
  from_location_id: z.string().optional(),
  to_location_id: z.string().optional(),
  vehicle_ref: z.string().optional(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        inventory_item_id: z.string().min(1),
        quantity_dispatched: z.number().positive("Quantity must be positive"),
        uom: z.string().optional(),
      })
    )
    .min(1, "A dispatch needs at least one line"),
})

const ListQuerySchema = z.object({
  indent_id: z.string().optional(),
  from_location_id: z.string().optional(),
  to_location_id: z.string().optional(),
  status: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(50),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/grns
 * @description List dispatch notes, most recent first.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { indent_id, from_location_id, to_location_id, status, limit, offset } =
    parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (indent_id) filters.indent_id = indent_id
  if (from_location_id) filters.from_location_id = from_location_id
  if (to_location_id) filters.to_location_id = to_location_id
  if (status) filters.status = status

  // F4.1 SC-1 — a GRN is visible at both ends: the dispatching warehouse
  // and the receiving store (shared/location-scope.ts).
  const scope = await resolveLocationScope(req, "grn")
  const [grns, count] = await pom.listAndCountGrns(
    applyLocationScope(filters, scope, ["from_location_id", "to_location_id"]),
    {
      take: limit,
      skip: offset,
      order: { dispatched_at: "DESC" },
    }
  )

  /*
   * Lines come back with the list, not only with a single GRN.
   *
   * A dispatch note whose contents are invisible until you open it makes the
   * list unusable for the question it exists to answer — "what went to this
   * store?" — and the screen had no items column at all because there was no
   * data to fill one.
   *
   * Fetched in ONE query across every GRN on the page rather than per row: a
   * page of 20 would otherwise be 20 round trips to render one column.
   */
  const grnIds = grns.map((grn) => grn.id as string)
  const allLines = grnIds.length
    ? await pom.listGrnLines({ grn_id: grnIds })
    : []

  const linesByGrn = new Map<string, typeof allLines>()
  for (const line of allLines) {
    const key = String(line.grn_id ?? "")
    const bucket = linesByGrn.get(key)
    if (bucket) {
      bucket.push(line)
    } else {
      linesByGrn.set(key, [line])
    }
  }

  const withLines = grns.map((grn) => ({
    ...grn,
    lines: linesByGrn.get(String(grn.id)) ?? [],
  }))

  res.json({ grns: withLines, count, limit, offset })
}

/**
 * @route POST /admin/grns
 * @description Dispatch against an approved indent, or push stock without one.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateGrnSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  const pom = req.scope.resolve(POM_MODULE)
  const dispatchedBy = getActorId(req)

  if (body.indent_id) {
    const indent = await pom.retrieveIndent(body.indent_id)

    const { result } = await dispatchIndentWorkflow(req.scope).run({
      input: {
        indent_id: body.indent_id,
        from_location_id: indent.warehouse_location_id as string,
        to_location_id: indent.store_location_id as string,
        lines: body.lines,
        dispatched_by: dispatchedBy,
        vehicle_ref: body.vehicle_ref,
      },
    })

    const lines = await pom.listGrnLines({ grn_id: result.id })
    return res.status(201).json({ grn: { ...result, lines } })
  }

  // A push has no indent to read locations from, so the caller must name both.
  if (!body.from_location_id || !body.to_location_id) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A dispatch without an indent must name both from_location_id and to_location_id"
    )
  }

  const { result } = await dispatchIndentWorkflow(req.scope).run({
    input: {
      indent_id: null,
      from_location_id: body.from_location_id,
      to_location_id: body.to_location_id,
      lines: body.lines,
      dispatched_by: dispatchedBy,
      vehicle_ref: body.vehicle_ref,
    },
  })

  const lines = await pom.listGrnLines({ grn_id: result.id })
  res.status(201).json({ grn: { ...result, lines } })
}
