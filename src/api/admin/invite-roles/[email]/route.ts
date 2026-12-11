import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

/**
 * DELETE /admin/invite-roles/:email - Remove all role pre-assignments for an email
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  // decodeURIComponent handles emails like mark%40cidroy.com → mark@cidroy.com
  const email = decodeURIComponent(req.params.email).toLowerCase()
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  const mappings = await uamService.getInviteRoleMappings(email)

  if (mappings.length === 0) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "No role pre-assignments found for this email", 404)
    return
  }

  for (const mapping of mappings) {
    await uamService.deleteInviteRoleMappings(mapping.id)
  }

  res.status(204).send()
}
