import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"

import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { createInvitationFlow } from "../../../lib/invitations/create-invitation"

/**
 * B.4 — the single canonical invitation surface.
 *
 * `POST /admin/invitations`  — create (existing-user direct-assign OR new-user
 *                              token+email), via the shared orchestration.
 * `GET  /admin/invitations`  — list canonical invitation records.
 *
 * Get / revoke live on `[id]/route.ts`; resend on `[id]/resend/route.ts`. The
 * legacy `/admin/invite-roles` + stock `/admin/invites` endpoints shim into
 * this same orchestration (B.4). The atomic accept transaction is B.6.
 */

const CreateInvitationSchema = z.object({
  email: z.string().email("Valid email is required"),
  role_ids: z.array(z.string().min(1)).min(1, "At least one role is required"),
  department: z.string().optional(),
  reporting_manager: z.string().optional(),
  organization_id: z.string().optional(),
  // Login-method restriction (018); sanitised in createInvitationFlow.
  login_policy: z
    .object({
      allowed: z.array(z.string()).optional(),
      forced: z.string().optional(),
      // Reserved, NOT enforced. Nothing checks this at sign-in yet — enforcing
      // it needs a force-enrolment-before-first-login flow. Rejected rather
      // than accepted-and-ignored so a caller can never store a security
      // setting the server does not honour. See login-methods.ts.
      require2fa: z
        .boolean()
        .optional()
        .refine((value) => value !== true, {
          message:
            "require2fa is not enforced yet; omit it rather than storing a restriction that is not applied.",
        }),
    })
    .optional(),
})

/** Map a MedusaError from the orchestration onto the standard error response. */
export function sendMedusaError(res: MedusaResponse, error: MedusaError): void {
  switch (error.type) {
    case MedusaError.Types.CONFLICT:
      return sendError(res, ApiErrorCode.CONFLICT, error.message, 409)
    case MedusaError.Types.NOT_FOUND:
      return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, error.message, 404)
    default:
      return sendError(res, ApiErrorCode.INVALID_STATE, error.message, 400)
  }
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const body = CreateInvitationSchema.parse(req.body)
    const invitedBy =
      (req as MedusaRequest & { auth_context?: { actor_id?: string } })
        .auth_context?.actor_id || "system"

    const result = await createInvitationFlow(req.scope, {
      ...body,
      invited_by: invitedBy,
    })
    res.status(201).json(result)
  } catch (error) {
    if (error instanceof z.ZodError) return sendZodError(res, error)
    if (error instanceof MedusaError) return sendMedusaError(res, error)
    throw error
  }
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uam = req.scope.resolve(UAM_MODULE) as unknown as {
    listInvitations: (
      filters: Record<string, unknown>,
      config?: Record<string, unknown>
    ) => Promise<Array<Record<string, unknown>>>
  }

  const filters: Record<string, unknown> = {}
  const status = (req.query.status as string | undefined)?.toLowerCase()
  if (status) filters.status = status
  const email = (req.query.email as string | undefined)?.toLowerCase()
  if (email) filters.email = email

  const invitations = await uam.listInvitations(filters, {
    order: { created_at: "DESC" },
  })

  res.json({ invitations, count: invitations.length })
}
