import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../../../lib/api-errors"
import { authContextOf } from "../../../lib/request-context"
import type { UAMService } from "@cortex/uam"
import type { DocumentVaultModuleService } from "@cortex/document-vault"

/**
 * GET /admin/shared-documents — "Shared with me".
 *
 * Lists documents shared *with* the calling user (by user, role, or
 * department), excluding public links and the caller's own documents.
 *
 * Recipients frequently have NO baseline document permission, so this route is
 * intentionally NOT behind the document Cerbos resource gate: its path is
 * `/admin/shared-documents`, which `getResourceFromPath` does not map (so the
 * authorization middleware returns null → no resource check). It is still
 * admin-authenticated, and the handler strictly scopes results to the caller's
 * own grants, so it can only ever reveal documents already shared with them.
 *
 * The response is projected to a safe allow-list of card fields (never
 * storage_key/storage_url/ocr_text/checksums/ai_summary) — the same philosophy
 * as the public-link route. Detailed per-field sensitivity masking still applies
 * when the recipient opens a document via GET /admin/documents/:id.
 */

// Safe, non-sensitive fields surfaced in the "Shared with me" list cards.
const SAFE_FIELDS = [
  "id",
  "filename",
  "original_filename",
  "display_name",
  "mime_type",
  "file_size",
  "file_extension",
  "document_type_id",
  "created_by",
  "created_at",
  "issue_date",
  "expiry_date",
  "sensitivity",
  "shared_permission",
] as const

function toSafeCard(doc: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of SAFE_FIELDS) {
    if (doc[f] !== undefined) out[f] = doc[f]
  }
  return out
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const userId = authContextOf(req)?.actor_id
  if (!userId) {
    return sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
  }

  const dms = req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE)
  const uam = req.scope.resolve<UAMService>(UAM_MODULE)

  let roleNames: string[] = []
  let department: string | null = null
  try {
    roleNames = (await uam.getUserRoleNames(userId)) || []
    const attrs = await uam.getUserAttributes(userId)
    department = attrs?.department || null
  } catch {
    // Role/attribute resolution failure → degrade to user-targeted shares only.
  }

  const raw = await dms.listDocumentsSharedWithPrincipal({
    userId,
    roleNames,
    department,
  })

  const documents = raw.map(toSafeCard)
  res.status(200).json({ documents, count: documents.length })
}
