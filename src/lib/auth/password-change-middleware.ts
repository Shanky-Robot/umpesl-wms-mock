/**
 * password-change-middleware.ts — Revokes all refresh tokens after a password update
 *
 * Applied to POST /auth/admin/emailpass/update. Intercepts the response —
 * if the update succeeds, all refresh tokens for the user are revoked.
 * Existing access tokens expire naturally within 15 minutes.
 */

import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { revokeAllUserTokens } from "./refresh-tokens"
import { UAM_MODULE } from "@cortex/uam"
import { authContextOf } from "../request-context"
import { interceptJson } from "../intercept-json"

export function passwordChangeMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const originalJson = res.json.bind(res)

  interceptJson(res, async function (data: unknown) {
    // Only act on successful password updates
    if (res.statusCode < 400) {
      const authContext = authContextOf(req)
      if (authContext?.actor_id) {
        try {
          // Resolve UAM service for DB dual-write (best-effort)
          let uamService
          try {
            uamService = req.scope.resolve(UAM_MODULE)
          } catch {
            // UAM not available — Redis-only mode
          }

          const count = await revokeAllUserTokens(authContext.actor_id, uamService)
          console.log(
            `[Auth] Password changed for user ${authContext.actor_id} — revoked ${count} refresh token(s)`,
          )
        } catch (error) {
          console.error("[Auth] Failed to revoke tokens after password change:", error)
        }
      }
    }

    return originalJson(data)
  })

  next()
}
