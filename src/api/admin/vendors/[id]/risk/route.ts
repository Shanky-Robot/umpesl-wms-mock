import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { getActorId } from "../../../../../lib/actor"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { POM_MODULE } from "../../../../../modules/pom"
import { VendorRiskLevel } from "../../../../../modules/pom/models"

const SetRiskSchema = z.object({
  risk_level: z.enum([
    VendorRiskLevel.LOW,
    VendorRiskLevel.MEDIUM,
    VendorRiskLevel.HIGH,
  ]),
  reason: z.string().trim().min(1, "A reason is required"),
})

/**
 * POST /admin/vendors/:id/risk — record a vendor's risk assessment.
 *
 * Authorized as `vendor.set_risk` (the `/risk` suffix), deliberately separate
 * from `vendor.update`: risk gates activation, so only an assessor may move
 * it. The assessor is recorded and may not activate the vendor afterwards.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = SetRiskSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve(POM_MODULE)
  try {
    const vendor = await pom.setVendorRisk(
      req.params.id,
      parsed.data.risk_level,
      parsed.data.reason,
      getActorId(req),
    )
    res.json({ vendor })
  } catch (error) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, (error as Error).message, 400)
  }
}
