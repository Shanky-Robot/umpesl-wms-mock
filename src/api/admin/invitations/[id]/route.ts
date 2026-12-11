import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

import { sendError, ApiErrorCode } from "../../../../lib/api-errors"

interface UamService {
  getInvitation: (id: string) => Promise<{ id: string; email: string } & Record<string, unknown>>
  revokeInvitation: (id: string) => Promise<{ id: string; status: string }>
  getInviteRoleMappings: (email: string) => Promise<Array<{ id: string }>>
  deleteInviteRoleMappings: (id: string) => Promise<unknown>
}

/** GET /admin/invitations/:id — a single canonical invitation. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uam = req.scope.resolve(UAM_MODULE) as unknown as UamService
  try {
    const invitation = await uam.getInvitation(req.params.id)
    res.json({ invitation })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Invitation not found", 404)
  }
}

/**
 * DELETE /admin/invitations/:id — revoke.
 *
 * Sets the canonical record to `revoked`, removes the legacy `invite_role_mapping`
 * rows, and deletes the linked Medusa invite so the accept link stops working
 * immediately (B.1 threat model §6.6 — revocation kills the token).
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const uam = req.scope.resolve(UAM_MODULE) as unknown as UamService

  let invitation: { id: string; email: string } & Record<string, unknown>
  try {
    invitation = await uam.getInvitation(req.params.id)
  } catch {
    return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Invitation not found", 404)
  }

  await uam.revokeInvitation(req.params.id)

  // Remove legacy mappings so a stale accept can't apply roles.
  const mappings = await uam.getInviteRoleMappings(invitation.email)
  for (const mapping of mappings) {
    await uam.deleteInviteRoleMappings(mapping.id)
  }

  // Invalidate the Medusa invite token (best-effort).
  const medusaInviteId = invitation.medusa_invite_id as string | undefined
  if (medusaInviteId) {
    try {
      const users = req.scope.resolve(Modules.USER) as unknown as {
        deleteInvites: (ids: string[]) => Promise<unknown>
      }
      await users.deleteInvites([medusaInviteId])
    } catch (error) {
      if (!(error instanceof MedusaError)) {
        console.warn(
          `[invitations] failed to delete Medusa invite ${medusaInviteId}:`,
          error instanceof Error ? error.message : error
        )
      }
    }
  }

  res.json({ id: req.params.id, email: invitation.email, revoked: true })
}
