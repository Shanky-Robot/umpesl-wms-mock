/**
 * Token-issue gate — never hand a fresh JWT to a blocked principal.
 *
 * The emailpass login routes and the `/auth/session/token` bridge mint a Medusa
 * JWT without looking at ban state: the plugin's credential provider verifies
 * the password directly (skipping better-auth's sign-in, which is where the
 * admin plugin refuses banned users), and the bridge only checks that a
 * better-auth session exists. The `/admin` and `/store` ban middleware rejects
 * those tokens on use, but a banned or deleted account should not be issued
 * one at all — nor the refresh token `loginResponseMiddleware` attaches.
 *
 * Wraps `res.json`: when the response carries a `token`, the principal it names
 * is checked with {@link checkPrincipalBlocked} (denylist, deleted, banned —
 * keyed by the Medusa user OR customer id, so a ban on ANY of the account's
 * identities counts). A blocked principal gets a 403 with no token.
 *
 * Registered LAST on each route so its wrapper is outermost: a withheld
 * (tokenless) response then skips the 2FA gate and refresh-token issuance
 * further in. Fails open on lookup errors, like the other auth gates — the
 * per-request ban middleware remains the backstop.
 */

import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { ApiErrorCode, sendError } from "../api-errors"
import { logger } from "../logger"
import { checkPrincipalBlocked } from "./ban-enforcement"
import { decodeJwtPayload } from "./decode-jwt-payload"
import { interceptJson } from "../intercept-json"

/** The Medusa actor id a freshly minted token names (user, else customer). */
function actorIdFromToken(token: string): string | undefined {
  const payload = decodeJwtPayload(token)
  const appMetadata = payload?.app_metadata as
    | { user_id?: string; customer_id?: string }
    | undefined
  const actorId =
    appMetadata?.user_id ??
    appMetadata?.customer_id ??
    (payload?.actor_id as string | undefined)
  return actorId || undefined
}

export function tokenIssueGateMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): void {
  const originalJson = res.json.bind(res)

  interceptJson(res, async function (data: unknown) {
    const payload = (data ?? {}) as Record<string, unknown>
    if (payload.token && typeof payload.token === "string" && res.statusCode < 400) {
      try {
        const actorId = actorIdFromToken(payload.token)
        if (actorId) {
          const { blocked, reason } = await checkPrincipalBlocked(
            req.scope,
            actorId
          )
          if (blocked) {
            logger.warn(
              `[token-issue-gate] withholding token for ${reason} principal ${actorId} on ${req.method} ${req.path}`
            )
            // Restore the inner json before replying so the error body flows
            // through the remaining gates untouched (it carries no token).
            res.json = originalJson
            sendError(
              res,
              ApiErrorCode.FORBIDDEN,
              reason === "banned"
                ? "Your account has been banned."
                : reason === "deleted"
                  ? "This account no longer exists."
                  : "Your session has been revoked. Please sign in again.",
              403,
              { reason }
            )
            return res
          }
        }
      } catch (error) {
        // Fail-open: the per-request ban middleware still rejects the token.
        logger.error(
          `[token-issue-gate] block check failed (returning token): ${
            error instanceof Error ? error.message : String(error)
          }`
        )
      }
    }
    return originalJson(data)
  })

  next()
}
