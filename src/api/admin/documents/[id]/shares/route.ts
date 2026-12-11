import type {
  AuthenticatedMedusaRequest,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { z } from "zod"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import type {
  DocumentShareDTO,
  DocumentVaultModuleService,
} from "@cortex/document-vault"
import { UAM_MODULE } from "@cortex/uam"
import type { UAMService } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { allowsPublicLink } from "../../../../../modules/document-vault/restricted-access"

/**
 * Share management for a document (F3.2).
 *
 * Authorization (the `share` action on the `document` resource) is
 * enforced by the Cerbos authorizationMiddleware before these handlers run —
 * the existing `/admin/documents*` matcher already covers this sub-route, and
 * getActionFromRequest maps every /shares sub-route (GET included) to `share`.
 *
 * Public (token) links are more sensitive than internal shares — they leave the
 * org boundary — so creating one (`share_type == "link"`) requires a dedicated
 * `document:public_link` grant on top of `share`, checked in the POST handler
 * below. Ownership is already enforced upstream by the `share` Cerbos rule and
 * the document-vault scope middleware.
 */

const CreateShareSchema = z
  .object({
    share_type: z.enum(["user", "role", "department", "email", "link"]),
    target_id: z.string().min(1).optional(),
    permission: z.enum(["view", "download", "edit", "full"]).optional().default("view"),
    expires_at: z.string().datetime().optional(),
    password: z.string().min(1).optional(),
    require_login: z.boolean().optional(),
    allow_download: z.boolean().optional(),
  })
  .strict()

function stripSecret(
  share: DocumentShareDTO,
): Omit<DocumentShareDTO, "password_hash"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password_hash, ...safe } = share
  return safe
}

function shareLinkBaseUrl(): string {
  const base = (process.env.SHARE_LINK_BASE_URL || process.env.BACKEND_URL || "").replace(
    /\/+$/,
    "",
  )
  return base ? `${base}/shared` : "/shared"
}

/** POST /admin/documents/:id/shares — create a user/role/department/email/link share. */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { id } = req.params

  const userId = req.auth_context?.actor_id
  if (!userId) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const dms = req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE)

  const doc = await dms.retrieveDocument(id).catch(() => null)
  if (!doc || doc.is_deleted) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Document not found", 404)
    return
  }

  let body: z.infer<typeof CreateShareSchema>
  try {
    body = CreateShareSchema.parse(req.body)
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }

  if (body.expires_at && new Date(body.expires_at).getTime() <= Date.now()) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, "expires_at must be in the future", 400)
    return
  }

  if (body.share_type === "link") {
    // Confidential and restricted documents never get a public link — it
    // would take them outside the organisation (document-access D3).
    if (!allowsPublicLink(doc.sensitivity)) {
      sendError(
        res,
        ApiErrorCode.FORBIDDEN,
        `Public links cannot be created for ${doc.sensitivity} documents`,
        403,
      )
      return
    }

    // Public links require the dedicated `document:public_link` grant (the
    // middleware already verified the base `share` action + ownership).
    const uam = req.scope.resolve<UAMService>(UAM_MODULE)
    const perms = await uam.getUserPermissions(userId).catch(() => null)
    if (perms?.document?.public_link !== true) {
      sendError(
        res,
        ApiErrorCode.FORBIDDEN,
        "You do not have permission to create public share links",
        403,
      )
      return
    }

    const share = await dms.createShareLink({
      document_id: id,
      permission: body.permission,
      expires_at: body.expires_at,
      password: body.password,
      require_login: body.require_login,
      allow_download: body.allow_download,
      created_by: userId,
      base_url: shareLinkBaseUrl(),
    })
    res.status(201).json({ share: stripSecret(share) })
    return
  }

  if (!body.target_id) {
    sendError(
      res,
      ApiErrorCode.VALIDATION_ERROR,
      `target_id is required for a ${body.share_type} share`,
      400,
    )
    return
  }

  const share = await dms.shareDocument({
    document_id: id,
    share_type: body.share_type,
    target_id: body.target_id,
    permission: body.permission,
    expires_at: body.expires_at,
    created_by: userId,
  })
  res.status(201).json({ share: stripSecret(share) })
}

/**
 * GET /admin/documents/:id/shares — list active shares (password hashes
 * stripped). Requires the `share` action, not `read`: the list includes public
 * link tokens, so only someone who may manage sharing can see it.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params

  const dms = req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE)

  const doc = await dms.retrieveDocument(id).catch(() => null)
  if (!doc || doc.is_deleted) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Document not found", 404)
    return
  }

  const shares = await dms.listSharesForDocument(id)
  res.json({ shares: shares.map(stripSecret) })
}
