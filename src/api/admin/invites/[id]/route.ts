import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Override built-in GET/DELETE /admin/invites/:id
 *
 * Individual invite management is handled by the custom Cortex flow:
 *   - DELETE /admin/invite-roles?email=<email>  → revoke invitation
 */

const DISABLED_RESPONSE = {
  message: "Built-in invitations are disabled.",
  hint: "Use the custom Cortex invitation system instead.",
  alternatives: {
    "Revoke invitation": "DELETE /admin/invite-roles?email=<email>",
    "List invitations": "GET /admin/invite-roles",
  },
}

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  console.log(`[BLOCKED] GET /admin/invites/${req.params.id}`)
  res.status(404).json(DISABLED_RESPONSE)
}

export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  console.log(`[BLOCKED] DELETE /admin/invites/${req.params.id}`)
  res.status(404).json(DISABLED_RESPONSE)
}
