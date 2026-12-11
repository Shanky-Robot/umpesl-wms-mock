import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import type { DocumentVaultModuleService } from "@cortex/document-vault"
import { sendError, ApiErrorCode } from "../../../../../../lib/api-errors"

/**
 * DELETE /admin/documents/:id/shares/:shareId — revoke a share (F3.2).
 *
 * Gated on the `share` action via Cerbos (getActionFromRequest maps every
 * /shares sub-route to `share`). That check is made against `:id` — so the
 * share must belong to `:id`, or the caller could revoke a share on any
 * document by naming one of their own documents in the path. Another
 * document's share is a 404. Idempotent otherwise (F3.2 EC-04): an unknown or
 * already-revoked share still returns success.
 */
export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const { id, shareId } = req.params

  const userId = req.auth_context?.actor_id
  if (!userId) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const dms = req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE)

  // Revoked shares are not returned, so an already-revoked share reads as null
  // and falls through to the idempotent no-op revoke.
  const share = await dms.retrieveDocumentShare(shareId).catch(() => null)
  if (share && share.document_id !== id) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Share not found", 404)
    return
  }

  await dms.revokeDocumentShare(shareId)

  res.json({ success: true })
}
