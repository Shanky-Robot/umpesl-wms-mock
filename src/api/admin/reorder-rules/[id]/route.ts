import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../../lib/api-errors"
import { POM_MODULE } from "../../../../modules/pom"

const UpdateSchema = z.object({
  min_quantity: z.number().nonnegative().optional(),
  max_quantity: z.number().positive().optional(),
  safety_stock: z.number().nonnegative().optional(),
  reorder_point: z.number().nonnegative().nullable().optional(),
  preferred_vendor_id: z.string().nullable().optional(),
  review_period_days: z.number().int().positive().optional(),
  consumption_window_days: z.number().int().positive().optional(),
  is_active: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * @route GET /admin/reorder-rules/:id
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const pom = req.scope.resolve(POM_MODULE)
  const reorderRule = await pom.retrieveReorderRule(req.params.id)

  res.json({ reorder_rule: reorderRule })
}

/**
 * @route PUT /admin/reorder-rules/:id
 * @description Adjust a rule's terms.
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const parsed = UpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve(POM_MODULE)
  const updated = await pom.updateReorderRules({
    id: req.params.id,
    ...parsed.data,
  })

  res.json({ reorder_rule: Array.isArray(updated) ? updated[0] : updated })
}

/**
 * @route DELETE /admin/reorder-rules/:id
 * @description Stop replenishing an item at a location.
 *
 * Soft-deleted, like everything else in the module: a rule that governed past
 * suggestions is part of the explanation for why stock was ordered, and hard
 * deletion would remove that record.
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const pom = req.scope.resolve(POM_MODULE)
  await pom.deleteReorderRules(req.params.id)

  res.json({ id: req.params.id, object: "reorder_rule", deleted: true })
}
