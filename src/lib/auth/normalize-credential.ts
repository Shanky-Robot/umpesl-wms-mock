import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/** Minimal better-auth surface used to hash a password in better-auth's format. */
export type BetterAuthPasswordContext = {
  password: { hash: (password: string) => Promise<string> }
}

/** Auth module that MAY be better-auth-backed (exposes `getAuth()`). */
export type AuthModuleMaybeBetterAuth = {
  getAuth?: () => Promise<{
    $context: BetterAuthPasswordContext | Promise<BetterAuthPasswordContext>
  }>
}

/**
 * Normalize a user's credential row so it is loginable via the stock
 * `/auth/user/emailpass` route on a better-auth-backed deployment.
 *
 * Two facts make a freshly-registered better-auth credential un-loginable via
 * the stock route:
 *  1. `authService.register("emailpass")` (better-auth `signUpEmail`) stores the
 *     credential with `provider_identity.entity_id = <auth identity id>`, but the
 *     credential provider's `authenticate` looks the row up by
 *     `entity_id = <email>` → no match → 401.
 *  2. Legacy stock-seeded users instead carry a Medusa **scrypt** hash, which
 *     better-auth's verifier (`$context.password.verify`) cannot read → 401.
 *
 * This rewrites the user's credential row to `entity_id = <email>` with a fresh
 * better-auth-format hash of `password` (written to BOTH the top-level
 * `password` column the provider reads AND `provider_metadata` so the engine's
 * password backfill can't revert it). Idempotent; a no-op on stock
 * `@medusajs/auth` (no `getAuth`).
 *
 * Shared by the super-admin seed and the B.6 invitation-accept flow so both
 * provision credentials the same, proven way.
 *
 * @returns number of credential rows normalized.
 */
export async function normalizeBetterAuthCredential(
  container: MedusaContainer,
  authService: AuthModuleMaybeBetterAuth,
  userId: string,
  email: string,
  password: string
): Promise<number> {
  const handle = await authService.getAuth?.()
  if (!handle) {
    return 0
  }
  const ctxRaw = handle.$context
  const ctx: BetterAuthPasswordContext =
    ctxRaw && typeof (ctxRaw as Promise<unknown>).then === "function"
      ? await (ctxRaw as Promise<BetterAuthPasswordContext>)
      : (ctxRaw as BetterAuthPasswordContext)
  const hash = await ctx.password.hash(password)

  const pg = container.resolve<{
    raw: (
      sql: string,
      bindings?: unknown[]
    ) => Promise<{ rowCount?: number; rows?: unknown[] }>
  }>(ContainerRegistrationKeys.PG_CONNECTION)

  const result = await pg.raw(
    `update provider_identity pi
        set entity_id = ?,
            password = ?,
            provider_metadata = jsonb_set(
              coalesce(pi.provider_metadata, '{}'::jsonb),
              '{password}', to_jsonb(?::text), true
            )
       from auth_identity ai
      where pi.auth_identity_id = ai.id
        and ai.app_metadata->>'user_id' = ?
        and pi.provider in ('credential', 'emailpass')
        and pi.deleted_at is null`,
    [email, hash, hash, userId]
  )

  // Mark the email verified. Both callers provision a proven-owned address —
  // the super-admin seed (org-owned) and the invite-accept flow (the invitee
  // clicked a tokenised link delivered to that mailbox) — so the account must
  // not surface as "unverified".
  await pg.raw(
    `update auth_identity
        set email_verified = true,
            updated_at = now()
      where app_metadata->>'user_id' = ?
        and deleted_at is null
        and email_verified is distinct from true`,
    [userId]
  )

  return result.rowCount ?? result.rows?.length ?? 0
}
