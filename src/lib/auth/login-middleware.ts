/**
 * login-middleware.ts — Wraps the MedusaJS login response to include a refresh token
 *
 * Applied to POST /auth/admin/emailpass (and the callback variant).
 * Intercepts res.json() — when the response contains { token }, it also
 * issues a refresh token and returns { token, refresh_token }.
 *
 * Captures user_agent and ip_address for device tracking in the DB.
 */

import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { issueRefreshToken } from "./refresh-tokens"
import { UAM_MODULE } from "@cortex/uam"
import { interceptJson } from "../intercept-json"

/** Decode a JWT payload without verifying the signature (already trusted). */
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".")
    if (parts.length !== 3) return null
    const payload = Buffer.from(parts[1], "base64url").toString("utf8")
    return JSON.parse(payload)
  } catch {
    return null
  }
}

export function loginResponseMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const originalJson = res.json.bind(res)

  interceptJson(res, async function (data: unknown) {
    const payload = (data ?? {}) as Record<string, unknown>
    // Only augment successful login responses that contain a JWT token
    if (payload.token && typeof payload.token === "string" && res.statusCode < 400) {
      try {
        // Decode the JWT to extract actor_id and auth_identity_id
        const decoded = decodeJwtPayload(payload.token)
        if (decoded?.actor_id && decoded?.auth_identity_id) {
          // Resolve UAM service for DB dual-write (best-effort)
          let uamService
          try {
            uamService = req.scope.resolve(UAM_MODULE)
          } catch {
            // UAM not available — Redis-only mode
          }

          const refreshToken = await issueRefreshToken(
            decoded.actor_id as string,
            decoded.auth_identity_id as string,
            uamService,
            {
              user_agent: req.headers["user-agent"] || null,
              ip_address: req.ip || null,
            },
          )
          return originalJson({ ...payload, refresh_token: refreshToken })
        }
      } catch (error) {
        console.error("[Auth] Failed to issue refresh token:", error)
        // Fall through — still return the original response
      }
    }

    return originalJson(data)
  })

  next()
}
