/**
 * rate-limit-middleware.ts — Redis-based login rate limiter
 *
 * Applied to POST /auth/admin/emailpass. Limits login attempts to
 * 5 per minute per email address. Uses Redis INCR with a 60-second TTL.
 *
 * On successful login, the counter is reset (handled in login-middleware.ts
 * by the natural TTL expiry — failed attempts accumulate, successes don't
 * need explicit reset since the window is short).
 */

import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { redisService } from "../../services/cache/redis.service"

const MAX_ATTEMPTS = parseInt(process.env.LOGIN_RATE_LIMIT || "5", 10)
const WINDOW_SECONDS = parseInt(process.env.LOGIN_RATE_WINDOW_SECONDS || "60", 10)

export async function rateLimitMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const body = req.body as { email?: unknown } | undefined
  const email = body?.email
  if (!email || typeof email !== "string") {
    return next()
  }

  const key = `mo:login_attempts:${email.toLowerCase()}`
  const client = redisService.getClient()

  try {
    const current = await client.incr(key)

    // Set TTL on first attempt
    if (current === 1) {
      await client.expire(key, WINDOW_SECONDS)
    }

    if (current > MAX_ATTEMPTS) {
      const ttl = await client.ttl(key)
      return res.status(429).json({
        message: `Too many login attempts. Try again in ${ttl > 0 ? ttl : WINDOW_SECONDS} seconds.`,
        type: "rate_limited",
        retry_after: ttl > 0 ? ttl : WINDOW_SECONDS,
      })
    }
  } catch (error) {
    // If Redis is down, fail-open (allow the login attempt)
    console.error("[Auth] Rate limit check failed:", error)
  }

  next()
}
