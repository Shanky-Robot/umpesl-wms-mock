import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { acceptInvitationSocialFlow } from "../../../lib/invitations/accept-invitation-social"

/**
 * Model B — public invitation-accept endpoint for SOCIAL sign-up.
 *
 * `POST /invitations/accept-social { token }`
 *
 * Called by the accept page AFTER the invitee has completed the OAuth
 * round-trip ("Continue with Google"), so a better-auth session cookie is
 * present on the request. Delegates to {@link acceptInvitationSocialFlow},
 * which binds that OAuth identity into a Medusa user — but only if the social
 * account's email matches the invited email. No password is involved.
 *
 * Public (no actor gate / no publishable key), same as the password accept.
 */
export const AUTHENTICATE = false

const AcceptSocialSchema = z.object({
  token: z.string().min(1, "Token is required"),
})

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const body = AcceptSocialSchema.parse(req.body)
    const result = await acceptInvitationSocialFlow(req.scope, {
      token: body.token,
      headers: req.headers,
    })
    res.status(200).json({ success: true, ...result })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendZodError(res, error)
    }
    if (error instanceof MedusaError) {
      if (error.type === MedusaError.Types.NOT_FOUND) {
        return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, error.message, 404)
      }
      if (error.type === MedusaError.Types.UNAUTHORIZED) {
        return sendError(res, ApiErrorCode.UNAUTHORIZED, error.message, 401)
      }
      if (error.type === MedusaError.Types.NOT_ALLOWED) {
        return sendError(res, ApiErrorCode.FORBIDDEN, error.message, 403)
      }
      return sendError(res, ApiErrorCode.INVALID_STATE, error.message, 400)
    }
    throw error
  }
}
