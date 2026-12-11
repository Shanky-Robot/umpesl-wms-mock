import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"
import { POM_MODULE } from "../../../../modules/pom"
import {
  assertCodeMutable,
  assertUnitDeletable,
} from "../../../../modules/pom/packaging-service"

/**
 * A single packaging unit (F6.1).
 *
 * Two rules live here rather than in the model, because both depend on how many
 * ladders reference the unit — a fact no column can hold:
 *
 * - the `code` is frozen once referenced, since it appears on historical
 *   documents and renaming it would change what they appear to say
 * - deleting a referenced unit is refused; deactivating is the escape hatch and
 *   stays open, so a unit can be withdrawn from new ladders without orphaning
 *   the ones that already use it
 */

const UpdateSchema = z.object({
  code: z
    .string()
    .min(1)
    .max(32)
    .regex(/^[A-Z0-9_]+$/, "Use uppercase letters, digits and underscores")
    .transform((value) => value.toUpperCase())
    .optional(),
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  is_active: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * @route GET /admin/packaging-units/:id
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  const [unit] = await pom.listPackagingUnits({ id })
  if (!unit) {
    return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Packaging unit not found", 404)
  }

  res.json({
    packaging_unit: {
      ...unit,
      ladder_count: await pom.countLaddersUsingUnit(id),
    },
  })
}

/**
 * @route PUT /admin/packaging-units/:id
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const parsed = UpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve(POM_MODULE)
  const [unit] = await pom.listPackagingUnits({ id })
  if (!unit) {
    return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Packaging unit not found", 404)
  }

  assertCodeMutable(
    { code: unit.code as string },
    parsed.data,
    await pom.countLaddersUsingUnit(id)
  )

  const updated = await pom.updatePackagingUnits({ id, ...parsed.data })
  res.json({
    packaging_unit: Array.isArray(updated) ? updated[0] : updated,
  })
}

/**
 * @route DELETE /admin/packaging-units/:id
 * @description Soft-delete. Refused while any ladder still references the unit.
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  const [unit] = await pom.listPackagingUnits({ id })
  if (!unit) {
    return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Packaging unit not found", 404)
  }

  assertUnitDeletable(
    unit.code as string,
    await pom.countLaddersUsingUnit(id)
  )

  await pom.deletePackagingUnits(id)
  res.status(200).json({ id, object: "packaging_unit", deleted: true })
}
