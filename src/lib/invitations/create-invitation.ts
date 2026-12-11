/**
 * B.4 — shared invitation-create orchestration.
 *
 * Single implementation used by BOTH the canonical `/admin/invitations` surface
 * and the `/admin/invite-roles` back-compat shim, so there is one code path for
 * creating an invitation regardless of the entrypoint.
 *
 * Writes the canonical `invitation` record (B.2, the new authority) AND — for a
 * NEW user — the legacy `invite_role_mapping` rows, because the existing accept
 * path (the `user.created` subscriber → `processInviteAcceptance`) still reads
 * the mappings. B.6 makes accept read the canonical record atomically and drops
 * this dual-write. The invitation email goes out over Novu on the shared
 * `organization-invitation` template (B.5, {@link sendInvitationNotification}).
 *
 * Existing users get roles assigned immediately (no token/email); the canonical
 * record is written as `accepted` for the audit trail.
 */
import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

import {
  normalizeLoginPolicy,
  type LoginMethodPolicyInput,
} from "../auth/login-methods"
import {
  applyInviteTenancy,
  assertInviteeNotMember,
  type InviteTenancy,
} from "./invite-tenancy"
import { sendInvitationNotification } from "./send-invitation-email"

export const RESEND_LIMIT = 3

export interface CreateInvitationParams {
  email: string
  role_ids: string[]
  department?: string
  reporting_manager?: string
  organization_id?: string
  invited_by: string
  /**
   * Login-method restriction the inviter set (card 018). Stored on the
   * invitation's `metadata.login_policy`; copied onto the created identity at
   * accept and enforced at sign-in. Omitted / normalising to nothing ⇒ no
   * restriction.
   */
  login_policy?: LoginMethodPolicyInput
  /**
   * Where the invitee will work (ULB + DMA / Sub-DMA scope), already resolved
   * from the inviter by `resolveInviteTenancy`. Stored on
   * `metadata.tenancy`; applied when the user is created.
   */
  tenancy?: InviteTenancy
}

export interface CreateInvitationResult {
  invitation: { id: string; status: string } & Record<string, unknown>
  email: string
  role_ids: string[]
  department?: string
  reporting_manager?: string
  /** True when the invitee already had an account and roles were applied directly. */
  roles_assigned: boolean
  assigned_count?: number
  /** The Medusa user-module invite (token owner) — only for new users. */
  medusa_invite?: { id: string; token?: string; expires_at?: Date } | null
  email_sent: boolean
  email_error?: string
}

/** Minimal UAM surface this orchestration uses (typed to avoid `any`). */
interface UamService {
  retrieveRole: (id: string) => Promise<{ name: string; is_active: boolean }>
  getInvitationsByEmail: (
    email: string
  ) => Promise<Array<{ id: string; status: string }>>
  createInvitation: (input: {
    email: string
    role_ids: string[]
    department?: string
    reporting_manager?: string
    organization_id?: string
    invited_by?: string
    medusa_invite_id?: string
    expires_at?: Date
    metadata?: Record<string, unknown>
  }) => Promise<{ id: string; status: string } & Record<string, unknown>>
  updateInvitation: (
    id: string,
    input: Record<string, unknown>
  ) => Promise<unknown>
  createInviteRoleMappings: (input: Record<string, unknown>) => Promise<unknown>
  processInviteAcceptance: (
    email: string,
    userId: string
  ) => Promise<{ assigned: number }>
}

interface UserModule {
  retrieveUser: (
    id: string
  ) => Promise<{ first_name?: string; last_name?: string } | null>
  listAndCountUsers: (
    filters: Record<string, unknown>,
    config: { take: number }
  ) => Promise<[Array<{ id: string }>, number]>
  listInvites: (
    filters: Record<string, unknown>,
    config: { take: number }
  ) => Promise<Array<{ id: string; accepted?: boolean }>>
  createInvites: (
    data: Array<{ email: string }>
  ) => Promise<Array<{ id: string; token?: string; expires_at?: Date }>>
  refreshInviteTokens: (
    ids: string[]
  ) => Promise<Array<{ id: string; token?: string; expires_at?: Date }>>
}

/**
 * Create an invitation (canonical + legacy dual-write + token + email).
 * Throws {@link MedusaError} on invalid roles or a duplicate pending invite;
 * callers translate that to the HTTP error response.
 */
export async function createInvitationFlow(
  scope: MedusaContainer,
  params: CreateInvitationParams
): Promise<CreateInvitationResult> {
  const uam = scope.resolve(UAM_MODULE) as unknown as UamService
  const users = scope.resolve(Modules.USER) as unknown as UserModule

  const email = params.email.toLowerCase()
  const { role_ids, department, reporting_manager, organization_id } = params
  const invitedBy = params.invited_by || "system"

  // Login-method restriction (018). Normalised here so an empty/invalid policy
  // stores nothing (no restriction) rather than an empty object.
  const loginPolicy = normalizeLoginPolicy(params.login_policy)
  const metadataEntries = {
    ...(loginPolicy ? { login_policy: loginPolicy } : {}),
    ...(params.tenancy ? { tenancy: params.tenancy } : {}),
  }
  const inviteMetadata = Object.keys(metadataEntries).length > 0 ? metadataEntries : undefined

  // Reject a duplicate live invitation (single canonical record per pending email).
  const existing = await uam.getInvitationsByEmail(email)
  if (existing.some((i) => i.status === "pending")) {
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "An invitation for this email already exists. Revoke it first."
    )
  }

  // Validate roles exist + are active; collect display names for the email.
  const roleNames: string[] = []
  for (const roleId of role_ids) {
    let role: { name: string; is_active: boolean }
    try {
      role = await uam.retrieveRole(roleId)
    } catch {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Role ${roleId} not found`
      )
    }
    if (!role.is_active) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Role ${role.name} is inactive`
      )
    }
    roleNames.push(role.name)
  }

  // Inviter display name (best-effort).
  let inviterName = "Admin"
  try {
    const inviter = await users.retrieveUser(invitedBy)
    const name = `${inviter?.first_name ?? ""} ${inviter?.last_name ?? ""}`.trim()
    if (name) inviterName = name
  } catch {
    // fall back to "Admin"
  }

  // Reporting-manager DISPLAY name for the email. The field now stores a
  // Medusa user id (017 manager lookup); resolve it to a human name for the
  // invitation email so the message never shows a raw `usr_…` id. Legacy
  // free-text values (or anything that isn't a resolvable user id) are passed
  // through unchanged — the stored `reporting_manager` remains the source of
  // truth either way.
  let managerDisplay = reporting_manager
  if (reporting_manager) {
    try {
      const mgr = await users.retrieveUser(reporting_manager)
      const name = `${mgr?.first_name ?? ""} ${mgr?.last_name ?? ""}`.trim()
      if (name) managerDisplay = name
    } catch {
      // not a resolvable user id → keep the original value for the email
    }
  }

  // Existing account? (Medusa invites only work for NEW users.)
  let existingUser: { id: string } | undefined
  try {
    const [found] = await users.listAndCountUsers({ email }, { take: 1 })
    existingUser = found[0]
  } catch {
    // treat as new user
  }

  // ── Existing user: assign roles directly, no token/email ──────────────────
  if (existingUser) {
    // An invitation is not a change of access: refuse someone who already
    // belongs to the Project before granting them anything here.
    await assertInviteeNotMember(scope, existingUser.id, params.tenancy)
    // Dual-write mappings so processInviteAcceptance can apply them.
    for (const roleId of role_ids) {
      await uam.createInviteRoleMappings({
        email,
        role_id: roleId,
        department,
        reporting_manager,
        invited_by: invitedBy,
      })
    }
    const applied = await uam.processInviteAcceptance(email, existingUser.id)
    if (params.tenancy) {
      await applyInviteTenancy(scope, existingUser.id, params.tenancy, invitedBy)
    }
    const invitation = await uam.createInvitation({
      email,
      role_ids,
      department,
      reporting_manager,
      organization_id,
      invited_by: invitedBy,
      metadata: inviteMetadata,
    })
    await uam.updateInvitation(invitation.id, { status: "accepted" })

    return {
      invitation: { ...invitation, status: "accepted" },
      email,
      role_ids,
      department,
      reporting_manager,
      roles_assigned: true,
      assigned_count: applied.assigned,
      medusa_invite: null,
      email_sent: false,
    }
  }

  // ── New user: canonical record + legacy mappings + token + email ──────────
  for (const roleId of role_ids) {
    await uam.createInviteRoleMappings({
      email,
      role_id: roleId,
      department,
      reporting_manager,
      invited_by: invitedBy,
    })
  }

  // Medusa invite owns the accept token; refresh if a live one exists.
  let medusaInvite: { id: string; token?: string; expires_at?: Date } | null =
    null
  try {
    const existingInvites = await users.listInvites({ email }, { take: 1 })
    if (existingInvites.length > 0 && !existingInvites[0].accepted) {
      const [refreshed] = await users.refreshInviteTokens([
        existingInvites[0].id,
      ])
      medusaInvite = refreshed
    } else {
      const [invite] = await users.createInvites([{ email }])
      medusaInvite = invite
    }
  } catch (error) {
    console.warn(
      `[invitations] Medusa invite create/refresh for ${email} failed:`,
      error instanceof Error ? error.message : error
    )
  }

  const invitation = await uam.createInvitation({
    email,
    role_ids,
    department,
    reporting_manager,
    organization_id,
    invited_by: invitedBy,
    medusa_invite_id: medusaInvite?.id,
    expires_at: medusaInvite?.expires_at
      ? new Date(medusaInvite.expires_at)
      : undefined,
    metadata: inviteMetadata,
  })

  // Send the invitation email via Novu (awaited so the response carries
  // delivery status).
  let emailSent = false
  let emailError: string | undefined
  const token = medusaInvite?.token
  if (token) {
    try {
      const result = await sendInvitationNotification(scope, {
        email,
        inviteToken: token,
        invitedByName: inviterName,
        roles: roleNames,
        department,
        reportingManager: managerDisplay,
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

  return {
    invitation,
    email,
    role_ids,
    department,
    reporting_manager,
    roles_assigned: false,
    medusa_invite: medusaInvite,
    email_sent: emailSent,
    email_error: emailSent ? undefined : emailError,
  }
}
