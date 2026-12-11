/**
 * refresh-tokens.ts — Redis + DB backed refresh token management
 *
 * Refresh tokens are opaque crypto-random strings. Only their SHA-256 hash
 * is stored in Redis (fast validation) and PostgreSQL (audit trail / device tracking).
 *
 * Redis key layout (prefix "mo:" is added by redisService automatically):
 *   refresh:<hash>                → JSON { user_id, auth_identity_id, created_at }
 *   user_refresh_tokens:<user_id> → Redis SET of token hashes
 *
 * DB table (UAM module): refresh_token
 *   Stores token_hash, user_id, expires_at, revoked, revoked_at, user_agent, ip_address
 */

import crypto from "crypto"
import { redisService } from "../../services/cache/redis.service"
import type { UAMService } from "@cortex/uam"

const REFRESH_TTL_DAYS = parseInt(process.env.REFRESH_TOKEN_TTL_DAYS || "7", 10)
const REFRESH_TTL_SECONDS = REFRESH_TTL_DAYS * 24 * 60 * 60

interface StoredToken {
  user_id: string
  auth_identity_id: string
  created_at: string
}

/** Optional DB service reference for dual-write: the UAM methods used here. */
type UAMServiceRef = Pick<
  UAMService,
  "recordRefreshToken" | "revokeAllRefreshTokensByUser" | "revokeRefreshTokenByHash"
>

/** Request metadata for device tracking. */
export interface TokenRequestMeta {
  user_agent?: string | null
  ip_address?: string | null
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex")
}

/**
 * Issue a new refresh token for a user.
 * Returns the raw token string to send to the client.
 *
 * If uamService is provided, also records the token in the database
 * for audit trail and device tracking.
 */
export async function issueRefreshToken(
  userId: string,
  authIdentityId: string,
  uamService?: UAMServiceRef,
  meta?: TokenRequestMeta,
): Promise<string> {
  const raw = crypto.randomBytes(48).toString("base64url")
  const hash = hashToken(raw)

  const data: StoredToken = {
    user_id: userId,
    auth_identity_id: authIdentityId,
    created_at: new Date().toISOString(),
  }

  const client = redisService.getClient()

  // Store token data and add hash to user's token set (pipeline for atomicity)
  const pipeline = client.pipeline()
  pipeline.setex(`refresh:${hash}`, REFRESH_TTL_SECONDS, JSON.stringify(data))
  pipeline.sadd(`user_refresh_tokens:${userId}`, hash)
  pipeline.expire(`user_refresh_tokens:${userId}`, REFRESH_TTL_SECONDS)
  await pipeline.exec()

  // Dual-write to DB for audit trail (best-effort, don't block on failure)
  if (uamService) {
    try {
      await uamService.recordRefreshToken({
        user_id: userId,
        token_hash: hash,
        expires_at: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
        user_agent: meta?.user_agent || null,
        ip_address: meta?.ip_address || null,
      })
    } catch (error) {
      console.error("[Auth] Failed to record refresh token in DB:", error)
    }
  }

  return raw
}

/**
 * Validate a refresh token. Returns the stored payload or null if
 * the token is invalid / expired / revoked.
 */
export async function validateRefreshToken(
  token: string,
): Promise<StoredToken | null> {
  const hash = hashToken(token)

  const client = redisService.getClient()
  const raw = await client.get(`refresh:${hash}`)
  if (!raw) return null

  try {
    return JSON.parse(raw) as StoredToken
  } catch {
    return null
  }
}

/**
 * Revoke a single refresh token (e.g. during rotation).
 * If uamService is provided, also marks it revoked in the database.
 */
export async function revokeRefreshToken(
  token: string,
  uamService?: UAMServiceRef,
): Promise<void> {
  const hash = hashToken(token)
  const client = redisService.getClient()

  // Look up the token to find the user so we can clean the set
  const raw = await client.get(`refresh:${hash}`)
  if (raw) {
    try {
      const data = JSON.parse(raw) as StoredToken
      await client.srem(`user_refresh_tokens:${data.user_id}`, hash)
    } catch {
      // best-effort set cleanup
    }
  }

  await client.del(`refresh:${hash}`)

  // Dual-write: mark revoked in DB
  if (uamService) {
    try {
      await uamService.revokeRefreshTokenByHash(hash)
    } catch (error) {
      console.error("[Auth] Failed to revoke refresh token in DB:", error)
    }
  }
}

/**
 * Revoke ALL refresh tokens for a user (logout-all, password change).
 * If uamService is provided, also marks them all revoked in the database.
 */
export async function revokeAllUserTokens(
  userId: string,
  uamService?: UAMServiceRef,
): Promise<number> {
  const client = redisService.getClient()
  const setKey = `user_refresh_tokens:${userId}`

  const hashes = await client.smembers(setKey)
  if (hashes.length === 0) return 0

  const pipeline = client.pipeline()
  for (const hash of hashes) {
    pipeline.del(`refresh:${hash}`)
  }
  pipeline.del(setKey)
  await pipeline.exec()

  // Dual-write: mark all revoked in DB
  if (uamService) {
    try {
      await uamService.revokeAllRefreshTokensByUser(userId)
    } catch (error) {
      console.error("[Auth] Failed to revoke all tokens in DB:", error)
    }
  }

  return hashes.length
}
