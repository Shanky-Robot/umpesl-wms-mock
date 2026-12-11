/**
 * Model B — accept an invitation by signing up with a SOCIAL provider.
 *
 * Counterpart to {@link acceptInvitationFlow} (the password accept). Instead of
 * registering an emailpass credential, this binds the identity better-auth
 * already created during the OAuth round-trip (the invitee clicked "Continue
 * with Google" on the accept page) into a Medusa user, then applies the
 * invitation's roles + login-method policy.
 *
 * Threat model:
 *  - §6.1/6.2 single-use / TTL — a used/expired invite is rejected.
 *  - §6.3 email-bind — the account email is the INVITE's email. Critically, the
 *    invitee's SOCIAL email must equal the invited email: you cannot claim an
 *    invite for mark@x.com while signed into a different Google account.
 *  - §6.4 no elevation — roles come only from the canonical invitation.
 *
 * Roles are applied by the `user.created` subscriber (single writer), fired by
 * the user creation here.
 */
import jwt from "jsonwebtoken"
import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { acceptInviteWorkflow } from "@medusajs/core-flows"
import { UAM_MODULE } from "@cortex/uam"

import { normalizeLoginPolicy, type LoginMethodPolicy } from "../auth/login-methods"

export interface AcceptInvitationSocialParams {
  /** The Medusa invite token from the accept link. */
  token: string
  /** Incoming request headers — carry the better-auth session cookie. */
  headers: unknown
}

export interface AcceptInvitationSocialResult {
  user_id: string
  email: string
  roles_assigned: number
  organization_id?: string
}

interface UserModuleLike {
  listInvites: (
    filters: Record<string, unknown>,
    config: { take: number }
  ) => Promise<
    Array<{
      id: string
      email: string
      accepted?: boolean
      expires_at?: Date | string | null
    }>
  >
  deleteUsers: (ids: string[]) => Promise<void>
}

interface AuthModuleLike {
  getAuth?: () => Promise<{
    api: {
      getSession: (args: { headers: unknown }) => Promise<{
        user?: { id?: string; email?: string; name?: string } | null
      } | null>
    }
  }>
  retrieveAuthIdentity?: (
    id: string
  ) => Promise<{ id: string; app_metadata?: Record<string, unknown> | null }>
  updateAuthIdentities?: (data: {
    id: string
    app_metadata?: Record<string, unknown>
  }) => Promise<unknown>
}

interface UamServiceLike {
  getInvitationsByEmail: (
    email: string
  ) => Promise<
    Array<
      {
        id: string
        status: string
        role_ids?: unknown
        organization_id?: string | null
        medusa_invite_id?: string | null
        metadata?: unknown
      } & Record<string, unknown>
    >
  >
  markInvitationAccepted: (id: string) => Promise<unknown>
}

const extractLoginPolicy = (
  metadata: unknown
): LoginMethodPolicy | undefined => {
  if (!metadata || typeof metadata !== "object") {
    return undefined
  }
  return normalizeLoginPolicy(
    (metadata as { login_policy?: unknown }).login_policy
  )
}

/** Split a display name into first/last (best-effort). */
const splitName = (name?: string): { first: string; last: string } => {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return { first: "", last: "" }
  }
  return { first: parts[0], last: parts.slice(1).join(" ") }
}

export async function acceptInvitationSocialFlow(
  scope: MedusaContainer,
  params: AcceptInvitationSocialParams
): Promise<AcceptInvitationSocialResult> {
  const token = params.token?.trim()
  if (!token) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Token is required")
  }

  const users = scope.resolve(Modules.USER) as unknown as UserModuleLike
  const authModule = scope.resolve(Modules.AUTH) as unknown as AuthModuleLike
  const uam = scope.resolve(UAM_MODULE) as unknown as UamServiceLike

  // ── 1. Validate the invite token (single-use, TTL) ────────────────────────
  let inviteId: string | undefined
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET as string) as {
      id?: string
    }
    inviteId = payload.id
  } catch {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "This invitation link is invalid or has expired."
    )
  }
  const [invite] = inviteId
    ? await users.listInvites({ id: inviteId }, { take: 1 })
    : []
  if (!invite) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found")
  }
  if (invite.accepted) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "This invitation has already been used"
    )
  }
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "This invitation has expired. Please ask your administrator to send a new invite."
    )
  }
  const email = invite.email.toLowerCase()

  // ── 2. Resolve the active social session (from the OAuth round-trip) ───────
  if (typeof authModule.getAuth !== "function") {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Social sign-up is not available on this deployment."
    )
  }
  const auth = await authModule.getAuth()
  const session = await auth.api.getSession({ headers: params.headers })
  const sessionUserId = session?.user?.id
  const sessionEmail = (session?.user?.email ?? "").toLowerCase()
  if (!sessionUserId || !sessionEmail) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "No active social sign-in. Please choose a provider and try again."
    )
  }

  // ── 3. SECURITY — the social account must be the invited email ────────────
  if (sessionEmail !== email) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `You're signed in as ${sessionEmail}, but this invitation is for ${email}. ` +
        `Sign in with the ${email} account and try again.`
    )
  }
  const authIdentityId = sessionUserId

  // ── 4. Roles/policy come from the canonical invitation (server-side) ──────
  const canonicalList = await uam.getInvitationsByEmail(email)
  const canonical =
    canonicalList.find((inv) => inv.medusa_invite_id === invite.id) ??
    canonicalList.find((inv) => inv.status === "pending")

  const { first, last } = splitName(session?.user?.name)

  const rollback: Array<() => Promise<void>> = []
  try {
    // ── 5. Bind the OAuth identity into a new Medusa user ───────────────────
    let userId: string
    try {
      const { result } = await acceptInviteWorkflow(scope).run({
        input: {
          invite_token: token,
          auth_identity_id: authIdentityId,
          user: { email, first_name: first, last_name: last },
        },
      })
      const created = Array.isArray(result) ? result[0] : result
      userId = (created as { id: string }).id
    } catch (error) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Failed to accept invitation: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
    const createdUserId = userId
    rollback.push(async () => {
      await users.deleteUsers([createdUserId])
    })

    // ── 6. Copy the login-method policy onto the identity (fail-closed) ─────
    const loginPolicy = extractLoginPolicy(canonical?.metadata)
    if (loginPolicy) {
      if (!authModule.retrieveAuthIdentity || !authModule.updateAuthIdentities) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Cannot apply the login-method restriction on this deployment."
        )
      }
      const identity = await authModule.retrieveAuthIdentity(authIdentityId)
      const currentMeta = (identity?.app_metadata ?? {}) as Record<
        string,
        unknown
      >
      await authModule.updateAuthIdentities({
        id: authIdentityId,
        app_metadata: { ...currentMeta, login_policy: loginPolicy },
      })
    }

    // ── 7. Mark the canonical invitation accepted ───────────────────────────
    if (canonical && canonical.status !== "accepted") {
      await uam.markInvitationAccepted(canonical.id)
    }

    const canonicalRoleIds = canonical?.role_ids
    const rolesAssigned = Array.isArray(canonicalRoleIds)
      ? canonicalRoleIds.length
      : 0
    const organizationId =
      typeof canonical?.organization_id === "string"
        ? canonical.organization_id
        : undefined

    return { user_id: userId, email, roles_assigned: rolesAssigned, organization_id: organizationId }
  } catch (error) {
    for (const undo of rollback.reverse()) {
      try {
        await undo()
      } catch (rollbackError) {
        console.warn(
          "[invitations] social accept rollback step failed:",
          rollbackError instanceof Error ? rollbackError.message : rollbackError
        )
      }
    }
    throw error
  }
}
