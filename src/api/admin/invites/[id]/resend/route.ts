import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"

/**
 * Override built-in POST /admin/invites/:id/resend
 *
 * Resending is handled by the custom Cortex flow:
 *   - POST /admin/invite-roles/resend?email=<email>
 */

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  console.log(`[BLOCKED] POST /admin/invites/${req.params.id}/resend`)
  sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Built-in invitations are disabled.", 404, {
    hint: "Use the custom Cortex invitation system instead.",
    alternative: "POST /admin/invite-roles/resend?email=<email>",
  })
}
