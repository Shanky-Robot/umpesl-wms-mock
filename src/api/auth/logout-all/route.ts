/**
 * POST /auth/logout-all — Sign the authenticated user out everywhere.
 *
 * Requires a Medusa bearer token or session (the `authenticate` middleware for
 * this route is registered in `src/api/middlewares.ts`; `/auth/*` is otherwise
 * unauthenticated, which left this route answering 401 to every caller).
 *
 * Revokes every credential that could mint or carry access:
 *   1. all refresh tokens (Redis + UAM dual-write);
 *   2. every better-auth session on any of the user's auth identities, so the
 *      `/auth/session/token` bridge cannot mint a new JWT from a lingering
 *      cookie;
 *   3. every outstanding JWT, via a "valid after" cut-off enforced by the
 *      ban-enforcement middleware — the user's next login is unaffected.
 */

import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

import { accessTokenTtlSeconds } from "../../../lib/auth/access-token-ttl"
import { revokeTokensIssuedBefore } from "../../../lib/auth/ban-enforcement"
import { revokeAllUserTokens } from "../../../lib/auth/refresh-tokens"
import { logger } from "../../../lib/logger"

/** Delete the better-auth sessions of every auth identity bound to the user. */
async function revokeBetterAuthSessions(
  req: AuthenticatedMedusaRequest,
  userId: string
): Promise<number> {
  const pg = req.scope.resolve<{
    raw: (
      sql: string,
      bindings?: unknown[]
    ) => Promise<{ rowCount?: number } | unknown>
  }>(ContainerRegistrationKeys.PG_CONNECTION)

  const result = await pg.raw(
    `delete from auth_session
      where user_id in (
        select id from auth_identity where app_metadata->>'user_id' = ?
      )`,
    [userId]
  )
  return (result as { rowCount?: number })?.rowCount ?? 0
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const userId = req.auth_context?.actor_id
  if (!userId) {
    return res.status(401).json({
      message: "Authentication required",
      type: "unauthorized",
    })
  }

  // Resolve UAM service for DB dual-write (best-effort)
  let uamService
  try {
    uamService = req.scope.resolve(UAM_MODULE)
  } catch {
    // UAM not available — Redis-only mode
  }

  // Revoke all refresh tokens in Redis + DB
  const revokedCount = await revokeAllUserTokens(userId, uamService)

  let revokedSessions = 0
  try {
    revokedSessions = await revokeBetterAuthSessions(req, userId)
  } catch (error) {
    logger.error(
      `[logout-all] better-auth session revoke failed for ${userId}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  // Every JWT issued before now stops working on the next request.
  await revokeTokensIssuedBefore(userId, accessTokenTtlSeconds())

  // Destroy session cookie if present
  const session = (req as { session?: { destroy?: (cb: () => void) => void } })
    .session
  if (session?.destroy) {
    await new Promise<void>((resolve) => {
      session.destroy?.(() => resolve())
    })
  }

  return res.json({
    success: true,
    revoked_tokens: revokedCount,
    revoked_sessions: revokedSessions,
    message: "Signed out everywhere. Existing access tokens no longer work.",
  })
}
