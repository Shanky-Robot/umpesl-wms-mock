import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"

/**
 * The UoM master (F6.1) — names of the containers goods move in.
 *
 * Reads are open to any authenticated principal by design. Unit names appear on
 * every order line, picking list and invoice; scoping them would break documents
 * for users entitled to read the document itself.
 *
 * The list carries `ladder_count` per unit because it is the only thing that
 * tells a user whether deleting one is safe — offering delete without it invites
 * a refusal the user could not have predicted.
 */

const UnitSchema = z.object({
  code: z
    .string()
    .min(1, "Code is required")
    .max(32)
    .regex(/^[A-Z0-9_]+$/, "Use uppercase letters, digits and underscores")
    .transform((value) => value.toUpperCase()),
  name: z.string().min(1, "Name is required").max(120),
  description: z.string().max(500).nullable().optional(),
  is_active: z.boolean().optional().default(true),
  metadata: z.record(z.unknown()).optional(),
})

const ListQuerySchema = z.object({
  code: z.string().optional(),
  is_active: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  limit: z.coerce.number().positive().max(1000).optional().default(200),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/packaging-units
 * @description List packaging units, each with the number of ladders using it.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { code, is_active, limit, offset } = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (code) filters.code = code
  if (is_active !== undefined) filters.is_active = is_active

  const [units, count] = await pom.listAndCountPackagingUnits(filters, {
    take: limit,
    skip: offset,
    order: { code: "ASC" },
  })

  // One query per unit is acceptable at master-data scale (tens of rows, edited
  // rarely). If this list ever grows past that, group the ladder rows instead.
  const withUsage = await Promise.all(
    units.map(async (unit) => ({
      ...unit,
      ladder_count: await pom.countLaddersUsingUnit(unit.id as string),
    }))
  )

  res.json({
    packaging_units: withUsage,
    count,
    limit,
    offset,
  })
}

/**
 * @route POST /admin/packaging-units
 * @description Create a packaging unit.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = UnitSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve(POM_MODULE)
  const created = await pom.createPackagingUnits(parsed.data)

  res.status(201).json({
    packaging_unit: Array.isArray(created) ? created[0] : created,
  })
}
