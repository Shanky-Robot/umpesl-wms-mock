/**
 * B.6 — atomic invitation-accept orchestration.
 *
 * One server-side operation that turns an invite token into a login-ready
 * account: it provisions the better-auth emailpass credential, creates the
 * Medusa user (consuming the stock invite), and normalizes the credential so
 * the stock login verifies it. Runs with explicit compensation — any step
 * failing unwinds the ones before it, so a partial failure never leaves a
 * half-provisioned account.
 *
 * Role/attribute application is owned by the `user.created` subscriber (the
 * single writer — subscribers/user-created.ts), fired by the user creation
 * here; this avoids a double-apply race. The result reports the intended role
 * count from the server-side mappings.
 *
 * Threat model (B.1 §6) baked in:
 *  - §6.1 single-use   — a used invite (`accepted`) is rejected.
 *  - §6.2 TTL          — an expired invite is rejected.
 *  - §6.3 email-bind   — the account email is the INVITE's email, never a
 *                        client-supplied value (the body carries password/profile only).
 *  - §6.4 no elevation — roles come ONLY from the canonical invitation / mappings,
 *                        never from the request body.
 *
 * Org membership: better-auth organization invites are accepted through
 * better-auth's own accept-invitation endpoint, which joins the org via the B.3
 * bridge (`afterAcceptInvitation`). This unified endpoint owns the canonical
 * (typically org-less) role-invite accept; when the canonical record carries an
 * `organization_id` it is surfaced on the result, but the better-auth member
 * join stays on the B.3 native path (the unified flow creates a Medusa user, not
 * a better-auth org user).
 */
import jwt from "jsonwebtoken"
import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { acceptInviteWorkflow } from "@medusajs/core-flows"
import { UAM_MODULE } from "@cortex/uam"

import {
  normalizeBetterAuthCredential,
  type AuthModuleMaybeBetterAuth,
} from "../auth/normalize-credential"
import {
  normalizeLoginPolicy,
  type LoginMethodPolicy,
} from "../auth/login-methods"

/** Minimum accepted password length. */
export const MIN_PASSWORD_LENGTH = 8

/**
 * Pull the login-method restriction (018) out of a canonical invitation's
 * `metadata.login_policy`, re-normalising defensively. Returns `undefined` when
 * there is no (valid) policy — i.e. no restriction.
 */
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

export interface AcceptInvitationParams {
  /** The Medusa invite token from the accept link. */
  token: string
  /** The password the invitee is setting for their new account. */
  password: string
  first_name?: string
  last_name?: string
}

export interface AcceptInvitationResult {
  user_id: string
  email: string
  roles_assigned: number
  /** Set when the canonical invitation was an org invite (membership via B.3). */
  organization_id?: string
}

interface AuthIdentityResult {
  success: boolean
  authIdentity?: { id: string } | null
  error?: string | null
}

interface AuthModuleLike extends AuthModuleMaybeBetterAuth {
  register: (
    provider: string,
    data: { body: Record<string, unknown> }
  ) => Promise<AuthIdentityResult>
  authenticate: (
    provider: string,
    data: { body: Record<string, unknown> }
  ) => Promise<AuthIdentityResult>
  deleteAuthIdentities?: (ids: string[]) => Promise<void>
  retrieveAuthIdentity?: (
    id: string
  ) => Promise<{ id: string; app_metadata?: Record<string, unknown> | null }>
  updateAuthIdentities?: (data: {
    id: string
    app_metadata?: Record<string, unknown>
  }) => Promise<unknown>
}

interface UserModuleLike {
  listInvites: (
    filters: Record<string, unknown>,
    config: { take: number }
  ) => Promise<
    Array<{ id: string; email: string; accepted?: boolean; expires_at?: Date | string | null }>
  >
  deleteUsers: (ids: string[]) => Promise<void>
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
      } & Record<string, unknown>
    >
  >
  markInvitationAccepted: (id: string) => Promise<unknown>
}

/**
 * Accept an invitation atomically. Throws {@link MedusaError} on an
 * invalid/used/expired token or a provisioning failure; the caller maps that to
 * the HTTP response. On any failure after the first mutation, all prior
 * mutations are compensated before the error propagates.
 */
export async function acceptInvitationFlow(
  scope: MedusaContainer,
  params: AcceptInvitationParams
): Promise<AcceptInvitationResult> {
  const token = params.token?.trim()
  const { password } = params
  if (!token) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Token is required")
  }
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
    )
  }

  const users = scope.resolve(Modules.USER) as unknown as UserModuleLike
  const authModule = scope.resolve(Modules.AUTH) as unknown as AuthModuleLike
  const uam = scope.resolve(UAM_MODULE) as unknown as UamServiceLike

  // ── 1. Validate the invite token (§6.1 single-use, §6.2 TTL) ──────────────
  // Medusa manages the invite token dynamically, so `listInvites({ token })`
  // never matches. Verify the JWT (signature + expiry, signed with JWT_SECRET)
  // and look the invite up by the `id` in the verified payload.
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

  // §6.3 email-bind — the account is created for the INVITE's email.
  const email = invite.email.toLowerCase()

  // ── 2. Roles/org come from the SERVER-side canonical invitation (§6.4) ────
  const canonicalList = await uam.getInvitationsByEmail(email)
  const canonical =
    canonicalList.find((inv) => inv.medusa_invite_id === invite.id) ??
    canonicalList.find((inv) => inv.status === "pending")

  const rollback: Array<() => Promise<void>> = []
  try {
    // ── 3. Provision (or reuse) the better-auth emailpass identity ──────────
    let authIdentityId: string
    const registered = await authModule.register("emailpass", {
      body: { email, password },
    })
    if (registered?.success && registered.authIdentity?.id) {
      const createdId = registered.authIdentity.id
      authIdentityId = createdId
      rollback.push(async () => {
        await authModule.deleteAuthIdentities?.([createdId])
      })
    } else {
      // A partial prior attempt may have left the identity — reuse it if the
      // password matches, else the account already exists (sign in instead).
      const authed = await authModule.authenticate("emailpass", {
        body: { email, password },
      })
      if (!authed?.success || !authed.authIdentity?.id) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "An account for this email already exists. Please sign in instead."
        )
      }
      authIdentityId = authed.authIdentity.id
    }

    // ── 4. Accept the stock invite → create the user + bind the identity ────
    let userId: string
    try {
      const { result } = await acceptInviteWorkflow(scope).run({
        input: {
          invite_token: token,
          auth_identity_id: authIdentityId,
          user: {
            email,
            first_name: params.first_name,
            last_name: params.last_name,
          },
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

    // ── 5. Normalize the credential so the stock login verifies it ──────────
    await normalizeBetterAuthCredential(scope, authModule, userId, email, password)

    // ── 5b. Copy the login-method restriction (018) onto the identity ───────
    //        The invitation carries the policy in `metadata.login_policy`; the
    //        durable enforcement point is the identity's `app_metadata` (the
    //        invitation is marked accepted / eventually pruned). This is part of
    //        the atomic flow ON PURPOSE: if a *restricted* invite cannot have
    //        its policy applied, the whole accept fails and rolls back, rather
    //        than silently creating an UNRESTRICTED identity (fail-closed).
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

    // ── 6. Roles/attributes are applied by the `user.created` subscriber ────
    //       (the single writer — see subscribers/user-created.ts), fired by the
    //       user creation in step 4. Report the intended count from the
    //       canonical invitation's `role_ids` (the legacy mappings are consumed
    //       + deleted by the subscriber, so they can't be counted here).
    const canonicalRoleIds = canonical?.role_ids
    const rolesAssigned = Array.isArray(canonicalRoleIds)
      ? canonicalRoleIds.length
      : 0

    // ── 7. Mark the canonical invitation accepted (the Medusa invite was ────
    //       consumed by the workflow in step 4).
    if (canonical && canonical.status !== "accepted") {
      await uam.markInvitationAccepted(canonical.id)
    }

    const organizationId =
      typeof canonical?.organization_id === "string"
        ? canonical.organization_id
        : undefined

    return { user_id: userId, email, roles_assigned: rolesAssigned, organization_id: organizationId }
  } catch (error) {
    // Compensate in reverse order; swallow rollback errors so the original
    // failure is what surfaces.
    for (const undo of rollback.reverse()) {
      try {
        await undo()
      } catch (rollbackError) {
        console.warn(
          "[invitations] accept rollback step failed:",
          rollbackError instanceof Error ? rollbackError.message : rollbackError
        )
      }
    }
    throw error
  }
}
