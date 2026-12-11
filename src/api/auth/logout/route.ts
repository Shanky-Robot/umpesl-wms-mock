/**
 * POST /auth/logout — Revoke a single refresh token (current session)
 *
 * Accepts { refresh_token } in the body. Revokes only that token, leaving
 * other sessions intact, and ends the caller's better-auth session when its
 * cookie is on the request — otherwise `/auth/session/token` could keep
 * minting JWTs from it after logout. Access tokens expire naturally (15 min
 * max).
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import {
  validateRefreshToken,
  revokeRefreshToken,
} from "../../../lib/auth/refresh-tokens"
import { UAM_MODULE } from "@cortex/uam"
import { logger } from "../../../lib/logger"

/** Auth-module surface for ending a better-auth session (plugin-only). */
type AuthModuleWithHandle = {
  getAuth?: () => Promise<{
    api: { signOut: (opts: { headers: unknown }) => Promise<unknown> }
  }>
}

/** Best-effort: end the better-auth session named by the request cookie. */
async function endBetterAuthSession(req: MedusaRequest): Promise<void> {
  if (!req.headers?.cookie) {
    return
  }
  try {
    const authModule = req.scope.resolve(Modules.AUTH, {
      allowUnregistered: true,
    }) as AuthModuleWithHandle | undefined
    if (typeof authModule?.getAuth !== "function") {
      return
    }
    const auth = await authModule.getAuth()
    await auth.api.signOut({ headers: req.headers })
  } catch (error) {
    logger.warn(
      `[logout] better-auth sign-out failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { refresh_token } = (req.body ?? {}) as { refresh_token?: unknown }

  if (!refresh_token || typeof refresh_token !== "string") {
    return res.status(400).json({
      message: "refresh_token is required",
      type: "invalid_request",
    })
  }

  // Validate the token exists before revoking
  const stored = await validateRefreshToken(refresh_token)
  if (!stored) {
    return res.status(401).json({
      message: "Invalid or expired refresh token",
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

  // Revoke just this one token
  await revokeRefreshToken(refresh_token, uamService)
  await endBetterAuthSession(req)

  return res.json({
    success: true,
    message: "Session revoked. Access token will expire within 15 minutes.",
  })
}
