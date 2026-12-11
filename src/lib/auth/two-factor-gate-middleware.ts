/**
 * 018 — 2FA-ordering fix (server-side JWT gate).
 *
 * The emailpass login route mints a Medusa JWT unconditionally, BEFORE 2FA is
 * verified — so a 2FA-enabled account could reach `/admin/*` with only its
 * password (the dashboard's 2FA redirect is client-side and bypassable). This
 * middleware closes that hole: when the just-authenticated account has 2FA
 * enabled, it WITHHOLDS the token from the response and returns
 * `{ two_factor_required: true }` instead. The client then completes the 2FA
 * challenge and mints the JWT via `/auth/session/token` (the bridge requires a
 * fully-authenticated better-auth session, so it is 2FA-safe).
 *
 * Safety:
 *  - **Fail-open.** Any error in the 2FA lookup returns the original token, so a
 *    transient fault never locks anyone out.
 *  - **Scoped to `two_factor_enabled` accounts only.** Accounts without 2FA are
 *    completely unaffected — their login response is returned untouched.
 *
 * Registered on the emailpass login routes, positioned AFTER
 * `loginResponseMiddleware` so its `res.json` wrapper runs first: a withheld
 * (tokenless) response then skips the refresh-token issuance downstream.
 */

import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { logger } from "../logger"
import { decodeJwtPayload } from "./decode-jwt-payload"
import { interceptJson } from "../intercept-json"

/**
 * Does 2FA apply to the account behind this login? Authoritative DB read.
 *
 * Matches on the auth-identity id OR the Medusa user id, because a single user
 * routinely owns MORE THAN ONE `auth_identity` row: the stock Medusa row
 * (created by the seed/register path, `provider_identity.entity_id` = the
 * email) and a better-auth-native row created later by magic-link, social, or
 * passkey sign-in. 2FA is enrolled through better-auth, so the flag lands on
 * the better-auth row — while `/auth/user/emailpass` authenticates against the
 * stock row and mints a JWT naming it.
 *
 * Keying on the JWT's `auth_identity_id` alone therefore reads the WRONG row,
 * finds `two_factor_enabled = false`, and lets the token through — leaving the
 * bypass this middleware exists to close wide open on exactly the accounts
 * that enrolled in 2FA. Verified against a live account with split identities.
 *
 * 2FA is a property of the human, not of one credential row, so the account is
 * gated when ANY non-deleted identity bound to that user has it enabled.
 */
async function isTwoFactorEnabled(
  req: MedusaRequest,
  authIdentityId: string,
  userId: string | undefined
): Promise<boolean> {
  const pg = req.scope.resolve<{
    raw: (
      sql: string,
      bindings?: unknown[]
    ) => Promise<{ rows?: unknown[] } | unknown[]>
  }>(ContainerRegistrationKeys.PG_CONNECTION)

  // When `userId` is absent the second predicate is bound to the identity id
  // as well, so it simply duplicates the first rather than needing a NULL
  // binding — a NULL here risks a Postgres "could not determine data type"
  // error, which the fail-open handler would swallow into a silent bypass.
  const result = await pg.raw(
    `select 1
       from auth_identity
      where two_factor_enabled = true
        and deleted_at is null
        and (id = ?::text or app_metadata->>'user_id' = ?::text)
      limit 1`,
    [authIdentityId, userId ?? authIdentityId]
  )
  const rows = ((result as { rows?: unknown[] })?.rows ?? result) as unknown[]
  return Array.isArray(rows) && rows.length > 0
}

export function twoFactorGateMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): void {
  const originalJson = res.json.bind(res)

  interceptJson(res, async function (data: unknown) {
    const payload = (data ?? {}) as Record<string, unknown>
    if (payload.token && typeof payload.token === "string" && res.statusCode < 400) {
      try {
        const decoded = decodeJwtPayload(payload.token)
        const authIdentityId = decoded?.auth_identity_id as string | undefined
        // `app_metadata.user_id` is the stable per-user key; `actor_id` carries
        // the same value on the emailpass JWT and covers older token shapes.
        const appMetadata = decoded?.app_metadata as
          | { user_id?: string }
          | undefined
        const userId =
          appMetadata?.user_id ?? (decoded?.actor_id as string | undefined)
        if (
          authIdentityId &&
          (await isTwoFactorEnabled(req, authIdentityId, userId))
        ) {
          logger.info(
            "[two-factor-gate] withholding JWT — account requires 2FA verification"
          )
          // Strip the token: the client must complete 2FA, then mint the JWT
          // via /auth/session/token. `token` is intentionally absent.
          return originalJson({ two_factor_required: true })
        }
      } catch (error) {
        // Fail-open: never withhold on a lookup fault.
        logger.error(
          `[two-factor-gate] 2FA check failed (returning token): ${
            error instanceof Error ? error.message : String(error)
          }`
        )
      }
    }
    return originalJson(data)
  })

  next()
}
