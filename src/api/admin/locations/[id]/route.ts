import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"
import { POM_MODULE } from "../../../../modules/pom"
import { assertLocationDeactivatable } from "../../../../modules/pom/distribution-validation"

const UpdateLocationSchema = z.object({
  parent_location_id: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * @route GET /admin/locations/:id
 * @description Retrieve one warehouse or store. `:id` is the stock-location id.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)
  const stockLocationService = req.scope.resolve(Modules.STOCK_LOCATION)

  const [profile] = await pom.listLocationProfiles({ stock_location_id: id })
  if (!profile) {
    return sendError(
      res,
      ApiErrorCode.RESOURCE_NOT_FOUND,
      `Location ${id} not found`,
      404
    )
  }

  const stockLocation = await stockLocationService
    .retrieveStockLocation(id)
    .catch(() => null)

  res.json({ location: { ...profile, stock_location: stockLocation } })
}

/**
 * @route POST /admin/locations/:id
 * @description Update a location; also the deactivation endpoint.
 *
 * Deactivation is guarded (FR-2, EC-12): a location holding stock or carrying
 * open indents cannot be switched off, because doing so would strand both. It
 * is never deleted — historical indents, GRNs and movements must stay readable.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const parsed = UpdateLocationSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const input = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const [profile] = await pom.listLocationProfiles({ stock_location_id: id })
  if (!profile) {
    return sendError(
      res,
      ApiErrorCode.RESOURCE_NOT_FOUND,
      `Location ${id} not found`,
      404
    )
  }

  if (input.is_active === false) {
    const inventoryService = req.scope.resolve(Modules.INVENTORY)

    const levels = await inventoryService.listInventoryLevels({
      location_id: id,
    })
    const onHandQuantity = levels.reduce(
      (n: number, l: { stocked_quantity?: number }) =>
        n + Number(l.stocked_quantity ?? 0),
      0
    )

    // Indents arrive in Phase 2. Until then there are none to strand, so the
    // guard reads zero — but it is wired through a narrow optional type rather
    // than hard-coded, so the check starts counting the moment the model exists
    // instead of silently staying at zero.
    const indentReader = pom as {
      listIndents?: (filters: Record<string, unknown>) => Promise<unknown[]>
    }
    const openIndentCount = indentReader.listIndents
      ? (
          await indentReader.listIndents({
            store_location_id: id,
            status: ["draft", "submitted", "approved", "partially_fulfilled"],
          })
        ).length
      : 0

    try {
      assertLocationDeactivatable({ onHandQuantity, openIndentCount })
    } catch (error) {
      if (error instanceof MedusaError) {
        return sendError(res, ApiErrorCode.INVALID_STATE, error.message, 400)
      }
      throw error
    }
  }

  const updated = await pom.updateLocationProfiles({
    id: profile.id,
    ...input,
  })

  res.json({ location: updated })
}
