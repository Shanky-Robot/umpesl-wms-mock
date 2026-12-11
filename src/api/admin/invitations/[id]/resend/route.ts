import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"
import { sendInvitationNotification } from "../../../../../lib/invitations/send-invitation-email"
import { RESEND_LIMIT } from "../../../../../lib/invitations/create-invitation"

interface UamService {
  getInvitation: (id: string) => Promise<
    {
      id: string
      email: string
      status: string
      role_ids: string[]
      department?: string | null
      reporting_manager?: string | null
      resend_count: number
      medusa_invite_id?: string | null
    } & Record<string, unknown>
  >
  updateInvitation: (id: string, input: Record<string, unknown>) => Promise<unknown>
  retrieveRole: (id: string) => Promise<{ name: string }>
}

interface UserModule {
  listInvites: (
    filters: Record<string, unknown>,
    config: { take: number }
  ) => Promise<Array<{ id: string; accepted?: boolean; token?: string; expires_at?: Date }>>
  createInvites: (
    data: Array<{ email: string }>
  ) => Promise<Array<{ id: string; token?: string; expires_at?: Date }>>
  refreshInviteTokens: (
    ids: string[]
  ) => Promise<Array<{ id: string; token?: string; expires_at?: Date }>>
}

/**
 * POST /admin/invitations/:id/resend — refresh the accept token + re-send the
 * email, capped at {@link RESEND_LIMIT}. Only valid for a `pending` invitation.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const uam = req.scope.resolve(UAM_MODULE) as unknown as UamService
  const users = req.scope.resolve(Modules.USER) as unknown as UserModule

  let invitation: Awaited<ReturnType<UamService["getInvitation"]>>
  try {
    invitation = await uam.getInvitation(req.params.id)
  } catch {
    return sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Invitation not found", 404)
  }

  if (invitation.status !== "pending") {
    return sendError(
      res,
      ApiErrorCode.INVALID_STATE,
      `Cannot resend a ${invitation.status} invitation`,
      400
    )
  }
  if (Number(invitation.resend_count) >= RESEND_LIMIT) {
    return sendError(
      res,
      ApiErrorCode.INVALID_STATE,
      `Resend limit (${RESEND_LIMIT}) reached`,
      400
    )
  }

  const email = invitation.email

  // Refresh or (re)create the Medusa invite token.
  let medusaInvite: { id: string; token?: string; expires_at?: Date } | null = null
  const existing = await users.listInvites({ email }, { take: 1 })
  if (existing.length > 0 && !existing[0].accepted) {
    const [refreshed] = await users.refreshInviteTokens([existing[0].id])
    medusaInvite = refreshed
  } else {
    const [created] = await users.createInvites([{ email }])
    medusaInvite = created
  }

  await uam.updateInvitation(invitation.id, {
    resend_count: Number(invitation.resend_count) + 1,
    medusa_invite_id: medusaInvite?.id ?? invitation.medusa_invite_id,
    expires_at: medusaInvite?.expires_at
      ? new Date(medusaInvite.expires_at)
      : undefined,
  })

  // Role display names for the email.
  const roleNames: string[] = []
  for (const roleId of invitation.role_ids ?? []) {
    try {
      roleNames.push((await uam.retrieveRole(roleId)).name)
    } catch {
      // skip unknown role
    }
  }

  let emailSent = false
  let emailError: string | undefined
  const token = medusaInvite?.token
  if (token) {
    try {
      const result = await sendInvitationNotification(req.scope, {
        email,
        inviteToken: token,
        invitedByName: "Admin",
        roles: roleNames,
        department: invitation.department ?? undefined,
        reportingManager: invitation.reporting_manager ?? undefined,
        expiresAt: medusaInvite?.expires_at
          ? new Date(medusaInvite.expires_at)
          : undefined,
      })
      emailSent = result.success
      if (!result.success) emailError = result.error
    } catch (err) {
      emailError = err instanceof Error ? err.message : String(err)
    }
  } else {
    emailError = "No invite token available — email skipped"
  }

  res.json({
    id: invitation.id,
    email,
    resend_count: Number(invitation.resend_count) + 1,
    resend_limit: RESEND_LIMIT,
    email_sent: emailSent,
    email_error: emailSent ? undefined : emailError,
  })
}
