import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import { sendError, ApiErrorCode } from "../../../lib/api-errors"
import { authContextOf } from "../../../lib/request-context"
import type { DocumentVaultModuleService } from "@cortex/document-vault"

/**
 * GET /shared/:token — public resolution of a document share link (F3.2).
 *
 * This is the ONE deliberately un-Cerbos'd path: access is gated entirely by
 * the token (existence, expiry, password, require_login) via the module's
 * validateShareToken. It lives at the top level (not /admin, not /store) so no
 * authentication middleware applies. It MUST never expose restricted /
 * confidential fields (storage_url, storage_key, ocr_text, ai_*, checksums).
 */

// Allow-list of fields safe to return to an anonymous link visitor.
const PUBLIC_FIELDS = [
  "id",
  "filename",
  "original_filename",
  "display_name",
  "mime_type",
  "file_size",
  "file_extension",
  "document_type_id",
  "created_at",
  "issue_date",
  "expiry_date",
  "sensitivity",
] as const

function toPublicDocument(doc: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of PUBLIC_FIELDS) {
    if (doc[f] !== undefined) out[f] = doc[f]
  }
  return out
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { token } = req.params
  const password =
    typeof req.query?.password === "string" ? req.query.password : undefined
  const isLoggedIn = Boolean(authContextOf(req)?.actor_id)

  const dms = req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE)
  const result = await dms.validateShareToken(token, { password, isLoggedIn })

  switch (result.status) {
    case "not_found":
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Share link not found", 404)
      return
    case "expired":
      sendError(res, ApiErrorCode.INVALID_STATE, "This share link has expired", 410)
      return
    case "forbidden":
      sendError(res, ApiErrorCode.FORBIDDEN, "A valid password is required", 403)
      return
    case "login_required":
      sendError(
        res,
        ApiErrorCode.UNAUTHORIZED,
        "You must be logged in to view this document",
        401,
      )
      return
  }

  // status === "ok"
  const share = result.share
  const documentId = share?.document_id
  if (!documentId) {
    // Folder links are not resolvable to a single document in this pass.
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Share link not found", 404)
    return
  }

  const doc = await dms.retrieveDocument(documentId).catch(() => null)
  if (!doc || doc.is_deleted) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Document not found", 404)
    return
  }

  res.json({
    document: toPublicDocument(doc),
    can_download: Boolean(result.allow_download),
    // Anonymous file streaming is a follow-up (needs a public stream route +
    // storage presign for un-authenticated callers); link metadata resolves now.
    download_url: null,
  })
}
