/**
 * Passkey signup on invite accept (018 / Model B for passkey).
 *
 * A passkey-only invitee has no account and no session — but better-auth's
 * passkey registration is session-gated. So we bootstrap:
 *
 *   1. create the account with a GENERATED (hidden) password,
 *   2. mint a better-auth session for it (server-side sign-in),
 *   3. THEN apply the login-method policy,
 *   4. return the session cookie so the browser can run the WebAuthn
 *      registration ceremony and add the passkey.
 *
 * Ordering matters: the policy MUST be applied AFTER the session is minted.
 * Applying it first would make the engine's login-method hook reject the very
 * emailpass sign-in we use to bootstrap the session (the policy is
 * `allowed: ["passkey"]`). Once the passkey is registered, that generated
 * password is permanently unusable — the policy blocks emailpass at login — so
 * the account is effectively passkey-only.
 *
 * The heavy lifting (token validation, user creation, credential normalisation)
 * is shared with the password accept via {@link provisionInvitedAccount}; this
 * flow adds the generated password + session bootstrap + deferred policy copy.
 */
import { randomBytes } from "crypto"
import jwt from "jsonwebtoken"
import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { acceptInviteWorkflow } from "@medusajs/core-flows"
import { UAM_MODULE } from "@cortex/uam"

import {
  normalizeBetterAuthCredential,
  type AuthModuleMaybeBetterAuth,
  type BetterAuthPasswordContext,
} from "../auth/normalize-credential"
import { normalizeLoginPolicy } from "../auth/login-methods"

export const MIN_PASSWORD_LENGTH = 8

export interface AcceptInvitationPasskeyParams {
  token: string
  first_name?: string
  last_name?: string
}

export interface AcceptInvitationPasskeyResult {
  user_id: string
  email: string
  roles_assigned: number
  organization_id?: string
  /** Set-Cookie header values from the bootstrapped session (forward to client). */
  setCookies: string[]
}

/**
 * Generate a strong random password the invitee never sees. Mixes character
 * classes so it satisfies any downstream complexity checks; only used to
 * bootstrap the account + session before the passkey is registered.
 */
const generateHiddenPassword = (): string => {
  const raw = randomBytes(24).toString("base64url")
  // Guarantee an upper, lower, digit, and symbol regardless of the random draw.
  return `Aa1!${raw}`
}

interface AuthApiLike extends AuthModuleMaybeBetterAuth {
  // Override getAuth with a richer (still assignable) return: it carries the
  // `$context` the normalize-credential contract needs AND the `api.signInEmail`
  // this flow uses to bootstrap the session.
  getAuth?: () => Promise<{
    $context: BetterAuthPasswordContext | Promise<BetterAuthPasswordContext>
    api: {
      signInEmail: (args: {
        body: { email: string; password: string }
        returnHeaders?: boolean
      }) => Promise<{ headers?: Headers } & Record<string, unknown>>
    }
  }>
  register: (
    provider: string,
    data: { body: Record<string, unknown> }
  ) => Promise<{ success: boolean; authIdentity?: { id: string } | null }>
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
    Array<{
      id: string
      email: string
      accepted?: boolean
      expires_at?: Date | string | null
    }>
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
        metadata?: unknown
      } & Record<string, unknown>
    >
  >
  markInvitationAccepted: (id: string) => Promise<unknown>
}

export async function acceptInvitationPasskeyFlow(
  scope: MedusaContainer,
  params: AcceptInvitationPasskeyParams
): Promise<AcceptInvitationPasskeyResult> {
  const token = params.token?.trim()
  if (!token) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Token is required")
  }

  const users = scope.resolve(Modules.USER) as unknown as UserModuleLike
  const authModule = scope.resolve(Modules.AUTH) as unknown as AuthApiLike
  const uam = scope.resolve(UAM_MODULE) as unknown as UamServiceLike

  // ── 1. Validate the invite token ──────────────────────────────────────────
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

  const canonicalList = await uam.getInvitationsByEmail(email)
  const canonical =
    canonicalList.find((inv) => inv.medusa_invite_id === invite.id) ??
    canonicalList.find((inv) => inv.status === "pending")

  const password = generateHiddenPassword()
  const rollback: Array<() => Promise<void>> = []

  try {
    // ── 2. Provision the account (generated password) ───────────────────────
    const registered = await authModule.register("emailpass", {
      body: { email, password },
    })
    if (!registered?.success || !registered.authIdentity?.id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "An account for this email already exists. Please sign in instead."
      )
    }
    const authIdentityId = registered.authIdentity.id
    rollback.push(async () => {
      await authModule.deleteAuthIdentities?.([authIdentityId])
    })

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

    await normalizeBetterAuthCredential(scope, authModule, userId, email, password)

    // ── 3. Mint a better-auth session BEFORE applying the policy ────────────
    //        (a passkey-only policy would otherwise block this emailpass
    //         sign-in — see the module header).
    if (typeof authModule.getAuth !== "function") {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Passkey sign-up is not available on this deployment."
      )
    }
    const auth = await authModule.getAuth()
    const signInResult = await auth.api.signInEmail({
      body: { email, password },
      returnHeaders: true,
    })
    const setCookies = signInResult.headers
      ? signInResult.headers.getSetCookie?.() ?? []
      : []
    if (setCookies.length === 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Could not start a passkey registration session. Please try again."
      )
    }

    // ── 4. NOW apply the login-method policy onto the identity ──────────────
    const loginPolicy = normalizeLoginPolicy(
      (canonical?.metadata as { login_policy?: unknown } | undefined)
        ?.login_policy
    )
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

    // ── 5. Mark the canonical invitation accepted ───────────────────────────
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

    return {
      user_id: userId,
      email,
      roles_assigned: rolesAssigned,
      organization_id: organizationId,
      setCookies,
    }
  } catch (error) {
    for (const undo of rollback.reverse()) {
      try {
        await undo()
      } catch (rollbackError) {
        console.warn(
          "[invitations] passkey accept rollback step failed:",
          rollbackError instanceof Error
            ? rollbackError.message
            : rollbackError
        )
      }
    }
    throw error
  }
}
