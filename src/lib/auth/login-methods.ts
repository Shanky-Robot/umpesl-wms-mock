/**
 * Login-method vocabulary + per-identity restriction policy (card 018).
 *
 * An inviter may constrain HOW an invitee is allowed to sign in. The policy is
 * captured on the invitation, copied onto the created `auth_identity`'s
 * `app_metadata` at accept, and enforced server-side on every sign-in path.
 *
 * This module is the single source of truth for the method vocabulary and the
 * policy shape, shared by the invite-create flow, the API schema, and the
 * sign-in enforcement guards so they can never drift.
 *
 * ENFORCEMENT STATUS — read before assuming a method is gated:
 *
 *  - `emailpass`  ENFORCED — `login-method-guard-middleware` on both
 *                 `/auth/user/emailpass` and `/auth/admin/emailpass`.
 *  - `magic-link` ENFORCED — engine `hooks.before` on `/sign-in/magic-link`.
 *  - social       ENFORCED — the `/auth/session/token` bridge.
 *  - `passkey`    **NOT ENFORCED.** The bridge's check only matches SOCIAL
 *                 providers, so a passkey session skips it entirely. A passkey
 *                 sign-in is therefore never blocked by a policy, which makes
 *                 passkey an unguarded route around any restriction once a user
 *                 has registered one. The method is deliberately hidden from
 *                 the invite UI (`login-policy-field.tsx`) so nobody can select
 *                 a restriction that would not hold. Kept in the vocabulary
 *                 because enforcement needs the name.
 *  - `require2fa` **NOT ENFORCED.** Enforcing it needs a
 *                 force-enrolment-before-first-login flow (the invitee has no
 *                 session to enrol against — the same bootstrap problem the
 *                 passkey accept flow solves). Both invite routes now REJECT
 *                 `true` rather than storing a setting nothing honours.
 *
 * The 2FA-ordering fix this once depended on HAS landed: the Medusa JWT is now
 * withheld until 2FA verification completes (`two-factor-gate-middleware`), so
 * `require2fa` is additive work, not blocked work.
 */

/**
 * The canonical sign-in methods a restriction can name. Values match the
 * `provider_identity.provider` strings (and the better-auth provider ids) so a
 * policy can be compared directly against the method an attempt used.
 */
export const LOGIN_METHODS = [
  "emailpass",
  "magic-link",
  "passkey",
  "google",
  "github",
  "zoho",
] as const

export type LoginMethod = (typeof LOGIN_METHODS)[number]

/** Human labels for the invite UI (keyed by method id). */
export const LOGIN_METHOD_LABELS: Record<LoginMethod, string> = {
  emailpass: "Email & password",
  "magic-link": "Magic link",
  passkey: "Passkey",
  google: "Google",
  github: "GitHub",
  zoho: "Zoho",
}

/**
 * Per-identity login-method restriction.
 *
 * - `allowed` empty ⇒ **no restriction** (any enabled method).
 * - `allowed` non-empty ⇒ hard allow-list; a method not in it is rejected.
 * - `forced` ⇒ single permitted method (implies `allowed = [forced]`); the
 *   accept UI offers only that method.
 * - `require2fa` ⇒ reserved; not enforced in increment 1 (see module note).
 */
export interface LoginMethodPolicy {
  allowed: LoginMethod[]
  forced?: LoginMethod
  require2fa?: boolean
}

/**
 * Loose, pre-validation shape accepted from an API body or stored json. Passed
 * to {@link normalizeLoginPolicy}, which sanitises it into a
 * {@link LoginMethodPolicy} (or `undefined`). Lets callers hand over
 * unvalidated strings without a cast.
 */
export interface LoginMethodPolicyInput {
  allowed?: string[]
  forced?: string
  require2fa?: boolean
}

/** Type guard: is `value` one of the known login methods? */
export const isLoginMethod = (value: unknown): value is LoginMethod =>
  typeof value === "string" &&
  (LOGIN_METHODS as readonly string[]).includes(value)

/**
 * Normalise arbitrary input (API body / stored json) into a clean policy, or
 * `undefined` when it imposes no restriction. Drops unknown method strings,
 * dedupes, and reconciles `forced` into `allowed`.
 */
export const normalizeLoginPolicy = (
  raw: unknown
): LoginMethodPolicy | undefined => {
  if (!raw || typeof raw !== "object") {
    return undefined
  }
  const input = raw as {
    allowed?: unknown
    forced?: unknown
    require2fa?: unknown
  }

  const allowed = Array.isArray(input.allowed)
    ? [...new Set(input.allowed.filter(isLoginMethod))]
    : []
  const forced = isLoginMethod(input.forced) ? input.forced : undefined
  const require2fa = input.require2fa === true ? true : undefined

  // A forced method is implicitly the only allowed one.
  const effectiveAllowed = forced
    ? [forced]
    : allowed

  // No allow-list, no forced method, no 2FA requirement ⇒ nothing to store.
  if (effectiveAllowed.length === 0 && !forced && !require2fa) {
    return undefined
  }

  return {
    allowed: effectiveAllowed,
    ...(forced ? { forced } : {}),
    ...(require2fa ? { require2fa } : {}),
  }
}

/**
 * Is `method` permitted under `policy`? Absent/empty policy ⇒ always allowed.
 * A `forced` method wins; otherwise the `allowed` list gates. This is the
 * single predicate every enforcement point calls.
 */
export const isMethodAllowed = (
  policy: LoginMethodPolicy | undefined | null,
  method: LoginMethod
): boolean => {
  if (!policy) {
    return true
  }
  if (policy.forced) {
    return method === policy.forced
  }
  if (!policy.allowed || policy.allowed.length === 0) {
    return true
  }
  return policy.allowed.includes(method)
}
