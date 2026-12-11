import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { sendInvitationNotification } from "../../../../lib/invitations/send-invitation-email"
import { RESEND_LIMIT } from "../route"
import { sendError, ApiErrorCode } from "../../../../lib/api-errors"
import { authContextOf } from "../../../../lib/request-context"
import { errorMessage } from "../../../../lib/errors"
import type { UAMService } from "@cortex/uam"
import type { IUserModuleService } from "@medusajs/framework/types"
import type { InviteDTO } from "@medusajs/framework/types"

/** Minimum minutes between resend attempts per email */
const RESEND_COOLDOWN_MINUTES = 30

/**
 * POST /admin/invite-roles/resend?email=<email>
 *
 * Re-sends the invitation email for an existing pre-assignment.
 * Limits: max RESEND_LIMIT attempts, with a cooldown between each.
 *
 * Uses the Medusa user module to either refresh an existing invite token
 * or create a fresh invite if the original was accepted/deleted.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const rawEmail = (req.query as Record<string, string>).email || ""
  const email = rawEmail.trim().toLowerCase()

  if (!email) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, "email query parameter is required", 400)
    return
  }

  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const mappings = await uamService.getInviteRoleMappings(email)

  if (mappings.length === 0) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "No role pre-assignments found for this email", 404)
    return
  }

  // ── Rate-limit check ───────────────────────────────────────────────────────
  const firstMapping = mappings[0]
  const meta = (firstMapping.metadata ?? {}) as Record<string, unknown>
  const resendCount = Number(meta.resend_count ?? 0)
  const lastResentAt =
    typeof meta.last_resent_at === "string" || typeof meta.last_resent_at === "number"
      ? new Date(meta.last_resent_at)
      : null

  if (resendCount >= RESEND_LIMIT) {
    sendError(res, ApiErrorCode.RATE_LIMITED, `Resend limit reached (${resendCount}/${RESEND_LIMIT}). No more resends are allowed for this invitation.`, 429, { resend_count: resendCount, limit: RESEND_LIMIT })
    return
  }

  if (lastResentAt) {
    const minutesSinceLast = (Date.now() - lastResentAt.getTime()) / 60_000
    if (minutesSinceLast < RESEND_COOLDOWN_MINUTES) {
      const minutesLeft = Math.ceil(RESEND_COOLDOWN_MINUTES - minutesSinceLast)
      sendError(res, ApiErrorCode.RATE_LIMITED, `Please wait ${minutesLeft} more minute(s) before resending.`, 429, { resend_count: resendCount, limit: RESEND_LIMIT })
      return
    }
  }

  // ── Get or refresh the Medusa invite token ─────────────────────────────────
  let medusaInvite: InviteDTO | null = null
  const userModuleService = req.scope.resolve<IUserModuleService>("user")

  try {
    // Look for an existing non-accepted invite for this email
    const existingInvites = await userModuleService.listInvites(
      { email },
      { take: 1 },
    )

    if (existingInvites.length > 0 && !existingInvites[0].accepted) {
      // Refresh the token so the user gets a fresh 24-hour link
      const refreshed = await userModuleService.refreshInviteTokens([
        existingInvites[0].id,
      ])
      medusaInvite = refreshed[0]
    }
  } catch (err: unknown) {
    console.warn("[UAM] Could not find/refresh existing invite:", errorMessage(err))
  }

  // Fall back: create a new invite if none found (original was accepted / deleted)
  if (!medusaInvite) {
    try {
      const [invite] = await userModuleService.createInvites([{ email }])
      medusaInvite = invite
    } catch (err: unknown) {
      console.error("[UAM] Failed to create invite for resend:", errorMessage(err))
      sendError(res, ApiErrorCode.INTERNAL_ERROR, "Failed to generate a new invite token. Please try again.", 500)
      return
    }
  }

  if (!medusaInvite?.token) {
    sendError(res, ApiErrorCode.INTERNAL_ERROR, "Failed to obtain invite token.", 500)
    return
  }

  // ── Update resend metadata ─────────────────────────────────────────────────
  const newMeta = {
    ...meta,
    resend_count: resendCount + 1,
    last_resent_at: new Date().toISOString(),
  }
  await uamService.updateInviteRoleMappings({
    id: firstMapping.id,
    metadata: newMeta,
  })

  // ── Collect role names and inviter display name ────────────────────────────
  const roleNames: string[] = []
  for (const mapping of mappings) {
    try {
      const role = await uamService.retrieveRole(mapping.role_id)
      roleNames.push(role.name)
    } catch {
      // Role may have been deleted
    }
  }

  let inviterName = "Admin"
  const authUser = authContextOf(req)
  if (authUser?.actor_id) {
    try {
      const inviterUser = await userModuleService.retrieveUser(authUser.actor_id)
      if (inviterUser?.first_name || inviterUser?.last_name) {
        inviterName =
          `${inviterUser.first_name || ""} ${inviterUser.last_name || ""}`.trim()
      }
    } catch {
      // Fall back to "Admin"
    }
  }

  // ── Send email (awaited so we can report delivery status) ─────────────────
  const expiresAt = medusaInvite.expires_at
    ? new Date(medusaInvite.expires_at)
    : undefined

  let emailSent = false
  let emailError: string | undefined

  try {
    const emailResult = await sendInvitationNotification(req.scope, {
      email,
      inviteToken: medusaInvite.token,
      invitedByName: inviterName,
      roles: roleNames,
      department: firstMapping.department || undefined,
      reportingManager: firstMapping.reporting_manager || undefined,
      expiresAt,
    })
    emailSent = emailResult.success
    if (!emailResult.success) {
      emailError = emailResult.error
      console.warn(`[UAM] Resend email to ${email} failed:`, emailError)
    } else {
      console.info(`[UAM] Resend email sent to ${email}`)
    }
  } catch (err: unknown) {
    emailError = errorMessage(err)
    console.error(`[UAM] Resend email exception for ${email}:`, err)
  }

  res.status(200).json({
    email,
    resend_count: resendCount + 1,
    limit: RESEND_LIMIT,
    remaining: RESEND_LIMIT - (resendCount + 1),
    email_sent: emailSent,
    email_error: emailSent ? undefined : emailError,
    // Return token only when email failed so the UI can show a copy-link option
    invite_token: emailSent ? undefined : medusaInvite.token,
  })
}
