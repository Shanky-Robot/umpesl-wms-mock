/**
 * POST /auth/token/refresh — Custom refresh endpoint (overrides MedusaJS built-in)
 *
 * Accepts { refresh_token } in the body. Validates it against Redis,
 * rotates to a new refresh token, and issues a fresh access JWT + refresh pair.
 * Records token operations in the database for audit trail.
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules, ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { generateJwtTokenForAuthIdentity } from "@medusajs/medusa/api/auth/utils/generate-jwt-token"
import {
  validateRefreshToken,
  revokeRefreshToken,
  issueRefreshToken,
} from "../../../../lib/auth/refresh-tokens"
import { UAM_MODULE } from "@cortex/uam"
import { checkPrincipalBlocked } from "../../../../lib/auth/ban-enforcement"
import type { ConfigModule } from "@medusajs/framework/types"

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { refresh_token } = (req.body ?? {}) as { refresh_token?: unknown }

  if (!refresh_token || typeof refresh_token !== "string") {
    return res.status(400).json({
      message: "refresh_token is required",
      type: "invalid_request",
    })
  }

  // Resolve UAM service for DB dual-write (best-effort)
  let uamService
  try {
    uamService = req.scope.resolve(UAM_MODULE)
  } catch {
    // UAM not available — Redis-only mode
  }

  // 1. Validate the refresh token in Redis
  const stored = await validateRefreshToken(refresh_token)
  if (!stored) {
    return res.status(401).json({
      message: "Invalid or expired refresh token",
      type: "unauthorized",
    })
  }

  // D.4 — do NOT re-mint for a banned / revoked principal. A killed session
  // (D.3) is caught at the /auth/session/token bridge via getSession, but the
  // refresh path validated only the token, so a banned/denylisted actor whose
  // refresh token still existed could re-mint. Gate the re-mint on the same
  // ban/denylist state the pre-auth middleware (D.2) enforces.
  const block = await checkPrincipalBlocked(req.scope, stored.user_id)
  if (block.blocked) {
    return res.status(401).json({
      message:
        block.reason === "banned"
          ? "Your account has been banned."
          : "Your session has been revoked. Please sign in again.",
      type: "unauthorized",
    })
  }

  // 2. Revoke the old refresh token (rotation — prevents reuse)
  await revokeRefreshToken(refresh_token, uamService)

  // 3. Retrieve the auth identity to generate a fresh JWT
  const authService = req.scope.resolve(Modules.AUTH)
  let authIdentity
  try {
    authIdentity = await authService.retrieveAuthIdentity(
      stored.auth_identity_id,
    )
  } catch {
    return res.status(401).json({
      message: "Auth identity not found — token revoked",
      type: "unauthorized",
    })
  }

  // 4. Generate a new access JWT (same pattern as MedusaJS built-in refresh route)
  const { http } = req.scope.resolve<ConfigModule>(
    ContainerRegistrationKeys.CONFIG_MODULE,
  ).projectConfig
  const jwtSecret = http.jwtSecret
  if (!jwtSecret) {
    // Never sign with an undefined secret — a misconfiguration, not a client error.
    return res.status(500).json({ message: "JWT secret is not configured" })
  }
  const token = await generateJwtTokenForAuthIdentity(
    {
      authIdentity,
      actorType: "user",
      container: req.scope,
    },
    {
      secret: jwtSecret,
      expiresIn: http.jwtExpiresIn,
      options: http.jwtOptions,
    },
  )

  // 5. Issue a new refresh token (with DB audit trail)
  const newRefreshToken = await issueRefreshToken(
    stored.user_id,
    stored.auth_identity_id,
    uamService,
    {
      user_agent: req.headers["user-agent"] || null,
      ip_address: req.ip || null,
    },
  )

  return res.json({ token, refresh_token: newRefreshToken })
}
