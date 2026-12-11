import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"
import { errorMessage } from "../../../../../lib/errors"
import type { IUserModuleService } from "@medusajs/framework/types"

/**
 * GET /admin/invites/debug/:token
 *
 * Admin-only diagnostic endpoint.
 * Use this to investigate "invite is invalid or expired" errors.
 *
 * Example:
 *   curl -H "Authorization: Bearer <admin_jwt>" \
 *        http://localhost:9000/admin/invites/debug/<token>
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { token } = req.params as Record<string, string>

  if (!token) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, "Token path parameter is required", 400)
    return
  }

  try {
    const userService = req.scope.resolve<IUserModuleService>("user")

    // Try exact token match
    // Medusa's invite filter type omits `token`, but the generated list
    // method filters on any column. Debug-only route.
    const invites = await userService.listInvites(
      { token } as Parameters<IUserModuleService["listInvites"]>[0],
      { take: 1 },
    )

    if (!invites || invites.length === 0) {
      // Not found — return recent invites to help compare tokens
      const recent = await userService.listInvites(
        {},
        { take: 5, order: { created_at: "DESC" } },
      )

      return res.json({
        found: false,
        token_searched: token.substring(0, 20) + "…",
        hint: "Token not found in the database. Compare with recent invites below.",
        recent_invites: recent.map((i) => ({
          id: i.id,
          email: i.email,
          token_preview: (i.token || "").substring(0, 20) + "…",
          token_length: (i.token || "").length,
          accepted: i.accepted,
          expires_at: i.expires_at,
          is_expired: i.expires_at
            ? new Date(i.expires_at) < new Date()
            : false,
          created_at: i.created_at,
        })),
      })
    }

    const invite = invites[0]
    const isExpired = invite.expires_at
      ? new Date(invite.expires_at) < new Date()
      : false

    const issues: string[] = []
    if (invite.accepted) issues.push("Already accepted")
    if (isExpired) issues.push("Token has expired")

    return res.json({
      found: true,
      invite: {
        id: invite.id,
        email: invite.email,
        accepted: invite.accepted,
        expires_at: invite.expires_at,
        is_expired: isExpired,
        token_length: (invite.token || "").length,
        created_at: invite.created_at,
        updated_at: invite.updated_at,
      },
      can_accept: !invite.accepted && !isExpired,
      issues,
    })
  } catch (err: unknown) {
    console.error("[invite-debug] Error:", err)
    sendError(res, ApiErrorCode.INTERNAL_ERROR, errorMessage(err), 500)
    return
  }
}
