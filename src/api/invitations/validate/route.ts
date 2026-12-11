import jwt from "jsonwebtoken"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { ApiErrorCode } from "../../../lib/api-errors"
import {
  normalizeLoginPolicy,
  type LoginMethodPolicy,
} from "../../../lib/auth/login-methods"

/**
 * GET /invitations/validate?token=<token>
 *
 * Public endpoint — no authentication required. Deliberately NOT under /store
 * (those routes require a publishable API key, which a logged-out invitee has
 * no way to send).
 * Validates a Medusa invite token and returns the invite's email so the
 * accept-invite page can pre-populate it (preventing email mismatches that
 * cause "invalid or expired" errors on /admin/invites/accept).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const rawToken = (req.query as Record<string, string>).token || ""
  const token = rawToken.trim()

  if (!token) {
    return res.status(400).json({ valid: false, error: { code: ApiErrorCode.VALIDATION_ERROR, message: "Token is required", status: 400 } })
  }

  try {
    // Medusa manages the invite token dynamically, so `listInvites({ token })`
    // never matches. Verify the JWT (signature + expiry, signed with
    // JWT_SECRET) and look the invite up by the `id` in the verified payload.
    let inviteId: string | undefined
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET as string) as {
        id?: string
      }
      inviteId = payload.id
    } catch (err) {
      const expired = err instanceof jwt.TokenExpiredError
      return res.status(400).json({
        valid: false,
        expired,
        error: {
          code: ApiErrorCode.INVALID_STATE,
          message: expired
            ? "This invitation has expired. Please ask your administrator to send a new invite."
            : "This invitation link is invalid.",
          status: 400,
        },
      })
    }

    const userService = req.scope.resolve("user") as {
      listInvites: (
        filters: Record<string, unknown>,
        config: { take: number },
      ) => Promise<
        Array<{
          id: string
          email: string
          accepted?: boolean
          expires_at?: Date | string | null
        }>
      >
    }
    const invites = inviteId
      ? await userService.listInvites({ id: inviteId }, { take: 1 })
      : []

    if (!invites || invites.length === 0) {
      return res.status(400).json({ valid: false, error: { code: ApiErrorCode.RESOURCE_NOT_FOUND, message: "Invitation not found", status: 404 } })
    }

    const invite = invites[0]

    if (invite.accepted) {
      return res.status(400).json({
        valid: false,
        error: { code: ApiErrorCode.INVALID_STATE, message: "This invitation has already been used", status: 400 },
        accepted: true,
      })
    }

    if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
      return res.status(400).json({
        valid: false,
        error: { code: ApiErrorCode.INVALID_STATE, message: "This invitation has expired. Please ask your administrator to send a new invite.", status: 400 },
        expired: true,
      })
    }

    // Resolve the invite's login-method policy (018 / Model B) so the accept
    // page can present the right signup UI — e.g. "Continue with Google"
    // instead of a password form when emailpass isn't an allowed method.
    // Best-effort: absence of a policy just yields the default (password) form.
    let loginPolicy: LoginMethodPolicy | undefined
    try {
      const uam = req.scope.resolve(UAM_MODULE) as unknown as {
        getInvitationsByEmail: (
          email: string
        ) => Promise<Array<{ status: string; metadata?: unknown }>>
      }
      const canonicalList = await uam.getInvitationsByEmail(
        (invite.email as string).toLowerCase()
      )
      const canonical =
        canonicalList.find((i) => i.status === "pending") ?? canonicalList[0]
      const meta = canonical?.metadata as { login_policy?: unknown } | undefined
      loginPolicy = normalizeLoginPolicy(meta?.login_policy)
    } catch {
      // best-effort — no policy ⇒ default password form
    }

    return res.json({
      valid: true,
      email: invite.email as string,
      expiresAt: invite.expires_at,
      loginPolicy: loginPolicy ?? null,
    })
  } catch (error: unknown) {
    console.error("[invite-validate] Error:", error)
    return res
      .status(500)
      .json({ valid: false, error: { code: ApiErrorCode.INTERNAL_ERROR, message: "Failed to validate invitation", status: 500 } })
  }
}
