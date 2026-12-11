import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { acceptInvitationFlow } from "../../../lib/invitations/accept-invitation"

/**
 * B.6 — public invitation-accept endpoint.
 *
 * `POST /invitations/accept { token, password, first_name?, last_name? }`
 *
 * Public (the invitee has no session yet — the invite token IS the credential).
 * Lives at a top-level custom path so it gets neither the `/admin` actor gate
 * nor the `/store` publishable-key requirement, and opts out of actor
 * authentication. Delegates to the atomic {@link acceptInvitationFlow}:
 * provision credential → create user → normalize credential → apply roles →
 * mark accepted, with rollback on partial failure. Roles/org derive from the
 * server-side canonical invitation only; the body carries password/profile
 * exclusively (B.1 §6).
 */
export const AUTHENTICATE = false

const AcceptInvitationSchema = z.object({
  token: z.string().min(1, "Token is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
})

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const body = AcceptInvitationSchema.parse(req.body)
    const result = await acceptInvitationFlow(req.scope, body)
    res.status(200).json({ success: true, ...result })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendZodError(res, error)
    }
    if (error instanceof MedusaError) {
      if (error.type === MedusaError.Types.NOT_FOUND) {
        return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, error.message, 404)
      }
      return sendError(res, ApiErrorCode.INVALID_STATE, error.message, 400)
    }
    throw error
  }
}
