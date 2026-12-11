import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { z } from "zod"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import { UAM_MODULE } from "@cortex/uam"

import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { DOCUMENT_SENSITIVITIES } from "../../../../../modules/document-vault/restricted-access"

/**
 * PUT /admin/documents/:id/sensitivity — classify a document (document-access
 * Phase 4).
 *
 * Sensitivity decides who may open a document: `restricted` limits it to the
 * owner, explicit shares and super_admin; `confidential` and `restricted`
 * cannot get public links. So changing it is the OWNER's call (or
 * super_admin's) — not that of an edit-share recipient or a document manager,
 * either of whom could otherwise downgrade a restricted document and expose it.
 *
 * The `/admin/documents*` Cerbos gate has already required `update` on the
 * document; this handler adds the owner-or-super_admin rule on top.
 */

const SensitivitySchema = z
  .object({ sensitivity: z.enum(DOCUMENT_SENSITIVITIES) })
  .strict()

interface DocumentRecord {
  id: string
  created_by?: string | null
  is_deleted?: boolean
  sensitivity?: string | null
}

interface SensitivityVault {
  retrieveDocument: (id: string) => Promise<DocumentRecord>
  updateDocuments: (data: { id: string; sensitivity: string }) => Promise<unknown>
}

interface RoleSource {
  getUserRoleNames: (userId: string) => Promise<string[]>
}

export async function PUT(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const userId = req.auth_context?.actor_id
  if (!userId) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const parsed = SensitivitySchema.safeParse(req.body)
  if (!parsed.success) {
    sendZodError(res, parsed.error)
    return
  }

  const vault = req.scope.resolve<SensitivityVault>(DMS_MODULE)
  const doc = await vault.retrieveDocument(req.params.id).catch(() => null)
  if (!doc || doc.is_deleted) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Document not found", 404)
    return
  }

  if (doc.created_by !== userId) {
    const roles = await req.scope
      .resolve<RoleSource>(UAM_MODULE)
      .getUserRoleNames(userId)
      .catch(() => [] as string[])
    if (!roles.includes("super_admin")) {
      sendError(
        res,
        ApiErrorCode.FORBIDDEN,
        "Only the document's owner can change its sensitivity",
        403,
      )
      return
    }
  }

  await vault.updateDocuments({ id: doc.id, sensitivity: parsed.data.sensitivity })
  res.json({
    document: { id: doc.id, sensitivity: parsed.data.sensitivity },
  })
}
