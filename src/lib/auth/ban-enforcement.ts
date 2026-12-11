/**
 * D.2 — pre-authorization ban / revocation enforcement.
 *
 * `banEnforcementMiddleware` runs on every `/admin/*` request AHEAD of the
 * Cerbos authorization middleware, so a banned or revoked principal is
 * rejected immediately — closing the up-to-`ACCESS_TOKEN_TTL` window (D1-01)
 * where a still-valid JWT kept authorizing `/admin/*` after a ban, because
 * authorization keyed only off `actor_id` and never looked at ban state.
 *
 * Two independent signals, cheapest first:
 *   1. **JWT denylist** (Redis) — populated by the ban fan-out (D.3), keyed by
 *      actor, `TTL = ACCESS_TOKEN_TTL`. Rejects OUTSTANDING tokens instantly
 *      (also covers session-revoke without a full ban). Empty until D.3 lands.
 *   2. **Persistent ban state** — `auth_identity.banned` / `ban_expires`, read
 *      by the principal's Medusa actor id (`app_metadata.user_id`, or
 *      `app_metadata.customer_id` for store customers). The DB is
 *      authoritative; a short-TTL Redis cache keeps per-request cost negligible
 *      and is invalidated on ban by the D.3 fan-out.
 *
 * A third, per-token signal covers sign-out-everywhere without a lockout: a
 * "valid after" timestamp per actor ({@link revokeTokensIssuedBefore}) rejects
 * every JWT issued before it while still accepting the user's next login.
 *
 * Availability: the ban lookup falls back to the DB if Redis is unavailable
 * (Redis is only a cache here), so enforcement still works with Redis down.
 * Unexpected errors fail-open + log — a middleware fault must not lock the
 * whole admin out, and the transient window is far smaller than the
 * JWT-lifetime window this closes.
 */

import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ApiErrorCode, sendError } from "../api-errors"
import { logger } from "../logger"
import { redisService } from "../../services/cache/redis.service"
import { decodeJwtPayload } from "./decode-jwt-payload"

/** Short cache so the DB isn't hit on every request; invalidated on ban (D.3). */
const BAN_CACHE_TTL_SECONDS = 30

const banStateKey = (actorId: string): string => `ban_state:${actorId}`
const denylistKey = (actorId: string): string => `jwt_denylist:${actorId}`
const validAfterKey = (actorId: string): string => `jwt_valid_after:${actorId}`

export type BlockReason = "banned" | "revoked" | "deleted"

export interface BlockCheckResult {
  blocked: boolean
  reason?: BlockReason
}

/**
 * Live ban state from the source of truth: is ANY of the principal's auth
 * identities currently banned (and not expired)? Banning any identity for a
 * user blocks the user.
 */
async function queryBanStateFromDb(
  container: MedusaContainer,
  actorId: string
): Promise<boolean> {
  const pg = container.resolve<{
    raw: (sql: string, bindings?: unknown[]) => Promise<{ rows?: unknown[] }>
  }>(ContainerRegistrationKeys.PG_CONNECTION)

  const result = await pg.raw(
    `select 1
       from auth_identity
      where (app_metadata->>'user_id' = ? or app_metadata->>'customer_id' = ?)
        and banned = true
        and (ban_expires is null or ban_expires > now())
        and deleted_at is null
      limit 1`,
    [actorId, actorId]
  )
  const rows = (result?.rows ?? result) as unknown[]
  return Array.isArray(rows) && rows.length > 0
}

/** Cached ban-state check (Redis short-TTL → DB on miss / Redis outage). */
async function isBanned(
  container: MedusaContainer,
  actorId: string
): Promise<boolean> {
  const client = redisService.getClient()

  try {
    const cached = await client.get(banStateKey(actorId))
    if (cached === "1") return true
    if (cached === "0") return false
  } catch {
    // Redis unavailable — fall through to the authoritative DB read.
  }

  const banned = await queryBanStateFromDb(container, actorId)

  try {
    await client.set(
      banStateKey(actorId),
      banned ? "1" : "0",
      "EX",
      BAN_CACHE_TTL_SECONDS
    )
  } catch {
    // Best-effort cache write.
  }
  return banned
}

const deletedStateKey = (actorId: string): string => `deleted_state:${actorId}`

/**
 * Is the principal's account deleted? In a better-auth deployment every admin
 * principal is backed by at least one `auth_identity`; `removeUser` soft-deletes
 * them. So "no active (non-deleted) identity remains for this actor" ⇒ the
 * account was deleted, and its still-valid stateless JWT must stop working.
 * Cached like ban state (invalidated instantly by the delete fan-out).
 */
async function queryAccountDeletedFromDb(
  container: MedusaContainer,
  actorId: string
): Promise<boolean> {
  const pg = container.resolve<{
    raw: (sql: string, bindings?: unknown[]) => Promise<{ rows?: unknown[] }>
  }>(ContainerRegistrationKeys.PG_CONNECTION)

  const result = await pg.raw(
    `select 1
       from auth_identity
      where (app_metadata->>'user_id' = ? or app_metadata->>'customer_id' = ?)
        and deleted_at is null
      limit 1`,
    [actorId, actorId]
  )
  const rows = (result?.rows ?? result) as unknown[]
  // Deleted when NO active identity remains for the actor.
  return !(Array.isArray(rows) && rows.length > 0)
}

/** Cached account-deleted check (Redis short-TTL → DB on miss / Redis outage). */
async function isAccountDeleted(
  container: MedusaContainer,
  actorId: string
): Promise<boolean> {
  const client = redisService.getClient()

  try {
    const cached = await client.get(deletedStateKey(actorId))
    if (cached === "1") return true
    if (cached === "0") return false
  } catch {
    // Redis unavailable — fall through to the authoritative DB read.
  }

  const deleted = await queryAccountDeletedFromDb(container, actorId)

  try {
    await client.set(
      deletedStateKey(actorId),
      deleted ? "1" : "0",
      "EX",
      BAN_CACHE_TTL_SECONDS
    )
  } catch {
    // Best-effort cache write.
  }
  return deleted
}

/** Is the principal's actor on the revocation denylist (populated by D.3)? */
async function isRevoked(actorId: string): Promise<boolean> {
  try {
    return (await redisService.getClient().exists(denylistKey(actorId))) === 1
  } catch {
    // Denylist unavailable → rely on the ban-state check as the backstop.
    return false
  }
}

/**
 * Was a token issued at `issuedAt` (JWT `iat`, epoch seconds) minted before the
 * actor's last sign-out-everywhere? Strictly earlier only, so a token minted in
 * the same second as the revocation (the user's fresh login) stays valid.
 */
async function isIssuedBeforeRevocation(
  actorId: string,
  issuedAt: number
): Promise<boolean> {
  try {
    const raw = await redisService.getClient().get(validAfterKey(actorId))
    if (!raw) return false
    const validAfter = Number(raw)
    return Number.isFinite(validAfter) && issuedAt < validAfter
  } catch {
    // Unavailable → the token's own expiry (ACCESS_TOKEN_TTL) is the backstop.
    return false
  }
}

/**
 * Core check: is this principal blocked (banned or revoked)? Denylist first
 * (cheapest + most urgent), then the per-token sign-out cut-off when the
 * caller knows the token's `iat`, then persistent ban state.
 *
 * @param issuedAt JWT `iat` (epoch seconds) of the presented token, if any.
 */
export async function checkPrincipalBlocked(
  container: MedusaContainer,
  actorId: string,
  issuedAt?: number
): Promise<BlockCheckResult> {
  if (await isRevoked(actorId)) {
    return { blocked: true, reason: "revoked" }
  }
  if (
    typeof issuedAt === "number" &&
    (await isIssuedBeforeRevocation(actorId, issuedAt))
  ) {
    return { blocked: true, reason: "revoked" }
  }
  // A deleted account outranks a ban — a still-valid stateless JWT for a
  // removed user must stop authorizing immediately (self-delete didn't log out).
  if (await isAccountDeleted(container, actorId)) {
    return { blocked: true, reason: "deleted" }
  }
  if (await isBanned(container, actorId)) {
    return { blocked: true, reason: "banned" }
  }
  return { blocked: false }
}

/**
 * Invalidate the short-TTL account-deleted cache for a principal. Called by the
 * delete fan-out so the next request re-reads the fresh (deleted) state rather
 * than a stale "active" entry.
 */
export async function invalidateDeletedStateCache(actorId: string): Promise<void> {
  try {
    await redisService.getClient().del(deletedStateKey(actorId))
  } catch {
    // Best-effort — a failed invalidation only delays enforcement by <=TTL.
  }
}

/**
 * Add a principal's actor to the revocation denylist (D.3). Every JWT bearing
 * this actor is then rejected by {@link banEnforcementMiddleware} until the
 * entry expires. `ttlSeconds` should equal the access-token lifetime so the
 * entry self-cleans once no outstanding JWT for the actor could still be
 * valid — persistent enforcement past that point is the ban-state check's job.
 */
export async function denylistActor(
  actorId: string,
  ttlSeconds: number
): Promise<void> {
  try {
    await redisService
      .getClient()
      .set(denylistKey(actorId), "1", "EX", Math.max(1, Math.floor(ttlSeconds)))
  } catch {
    // Best-effort — the persistent ban-state check is the backstop.
  }
}

/**
 * Remove a principal's actor from the revocation denylist (D.4). Called by the
 * unban fan-out so unbanning restores access immediately rather than waiting
 * for the denylist entry to self-expire after the access-token TTL.
 */
export async function removeActorFromDenylist(actorId: string): Promise<void> {
  try {
    await redisService.getClient().del(denylistKey(actorId))
  } catch {
    // Best-effort — the entry self-expires at the access-token TTL regardless.
  }
}

/**
 * Sign-out-everywhere: reject every JWT for this actor issued before now,
 * without denylisting the actor (which would also reject their next login for
 * the whole access-token lifetime). `ttlSeconds` should equal the access-token
 * lifetime — after it, no token older than the cut-off can still be valid.
 */
export async function revokeTokensIssuedBefore(
  actorId: string,
  ttlSeconds: number
): Promise<void> {
  try {
    await redisService
      .getClient()
      .set(
        validAfterKey(actorId),
        String(Math.floor(Date.now() / 1000)),
        "EX",
        Math.max(1, Math.floor(ttlSeconds))
      )
  } catch {
    // Best-effort — outstanding tokens still expire at the access-token TTL.
  }
}

/**
 * `iat` of the bearer JWT on this request, if one was presented. The token was
 * already verified by Medusa's `authenticate`, so the payload is only decoded.
 */
function bearerIssuedAt(req: MedusaRequest): number | undefined {
  const header = req.headers?.authorization
  if (typeof header !== "string" || !header.toLowerCase().startsWith("bearer ")) {
    return undefined
  }
  const iat = decodeJwtPayload(header.slice(7).trim())?.iat
  return typeof iat === "number" ? iat : undefined
}

/**
 * Invalidate the short-TTL ban-state cache for a principal. Called by the ban
 * fan-out (D.3) so the very next request re-reads the fresh DB state rather
 * than a stale "not banned" cache entry.
 */
export async function invalidateBanStateCache(actorId: string): Promise<void> {
  try {
    await redisService.getClient().del(banStateKey(actorId))
  } catch {
    // Best-effort — a failed invalidation only delays enforcement by <=TTL.
  }
}

/**
 * Express middleware: reject banned / revoked principals before Cerbos. Wired
 * on the global `/admin/*` matcher after `auditMiddleware`, before the
 * per-resource authorization middlewares, and on `/store/*` for customers.
 * No `actor_id` (unauthenticated) → pass through; Medusa's `authenticate`
 * handles that case downstream.
 */
export async function banEnforcementMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): Promise<void> {
  const actorId = (req as MedusaRequest & { auth_context?: { actor_id?: string } })
    .auth_context?.actor_id
  if (!actorId) {
    next()
    return
  }

  try {
    const { blocked, reason } = await checkPrincipalBlocked(
      req.scope,
      actorId,
      bearerIssuedAt(req)
    )
    if (blocked) {
      logger.warn(
        `[ban-enforcement] blocked ${reason} principal ${actorId} on ${req.method} ${req.path}`
      )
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
      return
    }
  } catch (error) {
    // Fail-open + log: a middleware fault must not lock the admin out.
    logger.error(
      `[ban-enforcement] check failed for ${actorId}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  next()
}
