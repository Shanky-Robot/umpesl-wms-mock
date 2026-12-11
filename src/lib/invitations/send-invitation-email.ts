/**
 * B.5 — unified invitation email over Novu.
 *
 * Replaces the legacy SMTP path (`emailService.sendInvitation`) for the
 * `/admin/invitations` create + resend flow. Dispatches through the
 * notification module (`Modules.NOTIFICATION`) on the SAME
 * {@link ORG_INVITATION_TEMPLATE} the better-auth organization plugin uses
 * (authored in Novu per A.4), so every invitation — canonical or org-bridged —
 * goes out on one channel and one template.
 *
 * Graceful degradation: when the notification module is not registered the
 * dispatch is skipped and reported as `{ success: false }` (mirrors the old
 * SMTP fallback) so an invite is never blocked on email delivery.
 */
import type { INotificationModuleService, MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { syncSubscriber } from "@cortex/notifications"

import { emailService } from "../../services/email-factory"

/**
 * Novu workflow trigger id for the invitation email. Shared with the
 * better-auth organization plugin's `sendInvitationEmail` sender and authored
 * in the Novu dashboard by A.4.
 */
export const ORG_INVITATION_TEMPLATE = "better-auth.organization-invitation"

/** Notification channel the invitation goes out on. */
export const INVITATION_CHANNEL = "email"

export interface SendInvitationNotificationParams {
  /** Invitee email (the notification recipient). */
  email: string
  /** Medusa invite token — owns the accept link. */
  inviteToken: string
  /** Display name of the inviter, for the template greeting. */
  invitedByName: string
  /** UAM role display names applied on accept. */
  roles: string[]
  department?: string
  reportingManager?: string
  /** Optional org name for org-bridged invites; falls back to the app name. */
  organizationName?: string
  expiresAt?: Date
}

/** Send the invitation straight over SMTP (e.g. MailHog), with the same link. */
async function sendInvitationBySmtp(
  params: SendInvitationNotificationParams,
  url: string
): Promise<{ success: boolean; error?: string }> {
  return await emailService.sendInvitation({
    email: params.email,
    inviteToken: params.inviteToken,
    invitedByName: params.invitedByName,
    roles: params.roles,
    department: params.department,
    reportingManager: params.reportingManager,
    expiresAt: params.expiresAt,
    inviteUrl: url,
  })
}

/**
 * Dispatch the invitation email through Novu. Builds the accept URL from the
 * Medusa invite token (the existing dashboard accept screen) and carries the
 * role/department/inviter context into the template payload.
 *
 * Falls back to plain SMTP (`SMTP_HOST`, e.g. MailHog) when notifications are
 * switched off (`NOTIFICATIONS_ENABLED` is not "true"), the notification
 * module is not registered, or Novu fails — so an invite never silently
 * disappears because Novu is down or not deployed.
 */
export async function sendInvitationNotification(
  scope: MedusaContainer,
  params: SendInvitationNotificationParams
): Promise<{ success: boolean; error?: string }> {
  const adminUrl = process.env.ADMIN_URL || "http://localhost:9000/app"
  const url = `${adminUrl}/accept-invite?token=${params.inviteToken}`

  const notification = scope.resolve(Modules.NOTIFICATION, {
    allowUnregistered: true,
  }) as INotificationModuleService | undefined | null

  if (!notification || process.env.NOTIFICATIONS_ENABLED !== "true") {
    return await sendInvitationBySmtp(params, url)
  }
  const organizationName =
    params.organizationName || process.env.EMAIL_FROM_NAME || "Cortex"

  try {
    // The notification-novu provider triggers Novu with `to` as a bare
    // subscriberId and does NOT set the email field, so a brand-new invitee
    // (not yet a Medusa user, so never synced by novu-sync-user) lands on a
    // subscriber with no address → Novu drops the email step (`missing_email`).
    // Upsert the subscriber WITH its email first (same fix A.7 uses for users).
    await syncSubscriber({ subscriberId: params.email, email: params.email })

    await notification.createNotifications({
      to: params.email,
      channel: INVITATION_CHANNEL,
      template: ORG_INVITATION_TEMPLATE,
      data: {
        url,
        inviteToken: params.inviteToken,
        inviterName: params.invitedByName,
        organizationName,
        // `role` (singular) is the A.4 template var; `roles` kept for richer
        // templates that list them individually.
        role: params.roles.join(", "),
        roles: params.roles,
        department: params.department,
        reportingManager: params.reportingManager,
        expiresAt: params.expiresAt
          ? new Date(params.expiresAt).toISOString()
          : undefined,
      },
    })
    return { success: true }
  } catch (error) {
    const novuError = error instanceof Error ? error.message : String(error)
    const smtp = await sendInvitationBySmtp(params, url)
    return smtp.success
      ? smtp
      : { success: false, error: `Novu: ${novuError}; SMTP: ${smtp.error ?? "failed"}` }
  }
}
