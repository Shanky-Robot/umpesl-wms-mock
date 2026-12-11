import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { acceptInvitationPasskeyFlow } from "../../../lib/invitations/accept-invitation-passkey"

/**
 * Passkey signup on invite accept (Model B for passkey).
 *
 * `POST /invitations/accept-passkey { token, first_name?, last_name? }`
 *
 * Provisions the account with a generated (hidden) password, mints a better-auth
 * session, applies the login-method policy, and returns the session cookies via
 * `Set-Cookie`. The accept page then runs the WebAuthn registration ceremony
 * (which requires that session) to add the invitee's passkey. Public — same as
 * the password / social accept endpoints.
 */
export const AUTHENTICATE = false

const AcceptPasskeySchema = z.object({
  token: z.string().min(1, "Token is required"),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
})

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const body = AcceptPasskeySchema.parse(req.body)
    const { setCookies, ...result } = await acceptInvitationPasskeyFlow(
      req.scope,
      body
    )

    // Forward the bootstrapped session cookie(s) so the browser can run the
    // passkey registration ceremony against /better-auth/passkey/*.
    if (setCookies.length > 0) {
      res.setHeader("Set-Cookie", setCookies)
    }

    res.status(200).json({ success: true, ...result })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendZodError(res, error)
    }
    if (error instanceof MedusaError) {
      if (error.type === MedusaError.Types.NOT_FOUND) {
        return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, error.message, 404)
      }
      if (error.type === MedusaError.Types.NOT_ALLOWED) {
        return sendError(res, ApiErrorCode.FORBIDDEN, error.message, 403)
      }
      return sendError(res, ApiErrorCode.INVALID_STATE, error.message, 400)
    }
    throw error
  }
}
