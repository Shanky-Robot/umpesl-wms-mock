import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Override built-in Medusa invite CRUD routes.
 *
 * The built-in GET /admin/invites (list) and POST /admin/invites (create)
 * are disabled because Cortex uses a custom invitation flow:
 *   - POST /admin/invite-roles   → create invitation with pre-assigned roles
 *   - GET  /admin/invite-roles   → list pending invitations
 *
 * NOTE: POST /admin/invites/accept is NOT blocked — the accept-invite page
 * depends on that built-in endpoint to finalize user creation.
 */

const DISABLED_RESPONSE = {
  message: "Built-in invitations are disabled.",
  hint: "Use the custom Cortex invitation system instead.",
  alternatives: {
    "List invitations": "GET /admin/invite-roles",
    "Create invitation": "POST /admin/invite-roles",
    "Resend invitation": "POST /admin/invite-roles/resend?email=<email>",
    "Revoke invitation": "DELETE /admin/invite-roles?email=<email>",
  },
}

export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  console.log(`[BLOCKED] GET /admin/invites — use GET /admin/invite-roles`)
  res.status(404).json(DISABLED_RESPONSE)
}

export const POST = async (_req: MedusaRequest, res: MedusaResponse) => {
  console.log(`[BLOCKED] POST /admin/invites — use POST /admin/invite-roles`)
  res.status(404).json(DISABLED_RESPONSE)
}
