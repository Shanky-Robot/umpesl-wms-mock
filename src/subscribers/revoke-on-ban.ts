import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import {
  denylistActor,
  invalidateBanStateCache,
  invalidateDeletedStateCache,
  removeActorFromDenylist,
} from "../lib/auth/ban-enforcement"
import { accessTokenTtlSeconds } from "../lib/auth/access-token-ttl"
import { revokeAllUserTokens } from "../lib/auth/refresh-tokens"
import { logger } from "../lib/logger"

/**
 * D.3 — immediate revocation on ban.
 *
 * When the better-auth ban route emits `user.banned` (cortex-core), fan out the
 * consumer-side revocation so no credential survives the ban:
 *   1. Purge the user's Redis refresh tokens (+ DB dual-write via UAM).
 *   2. Denylist their outstanding JWTs for the access-token lifetime — the D.2
 *      middleware rejects them instantly (and the entry self-cleans on expiry).
 *   3. Invalidate the D.2 short-TTL ban-state cache so the very next request
 *      re-reads the fresh (banned) state instead of a stale "not banned" entry.
 *
 * Best-effort + idempotent: a failure here must not break the ban write; the
 * persistent ban-state check (D.2, DB-authoritative) is the backstop.
 */
export default async function revokeOnBanHandler({
  event,
  container,
}: SubscriberArgs<{ userId?: string; id?: string }>): Promise<void> {
  // Ban/unban/plugin-delete events carry `userId`; Medusa's built-in
  // `user.deleted` carries `id` (also the Medusa user id) — accept either.
  const userId = event.data?.userId ?? event.data?.id
  if (!userId) {
    logger.warn(`[revoke-on-ban] ${event.name} received with no userId`)
    return
  }

  // D.4 — unban restores access immediately: drop the denylist entry (rather
  // than waiting out its access-token-TTL expiry) and refresh the ban-state
  // cache. Sessions/refresh tokens are NOT restored — the user re-authenticates
  // to obtain new ones.
  if (event.name === "user.unbanned") {
    try {
      await removeActorFromDenylist(userId)
      await invalidateBanStateCache(userId)
      logger.info(
        `[revoke-on-ban] restored user ${userId}: cleared JWT denylist + ban cache`
      )
    } catch (error) {
      logger.error(
        `[revoke-on-ban] restore failed for ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
    return
  }

  // Best-effort UAM handle so revokeAllUserTokens can dual-write DB revocation.
  let uamService: unknown
  try {
    uamService = container.resolve("uam")
  } catch {
    uamService = undefined
  }

  try {
    const purged = await revokeAllUserTokens(
      userId,
      uamService as Parameters<typeof revokeAllUserTokens>[1]
    )
    await denylistActor(userId, accessTokenTtlSeconds())
    await invalidateBanStateCache(userId)
    // On delete, also drop the deleted-state cache so the D.2 gate re-reads the
    // fresh (now-deleted) state on the very next request — instant lock-out.
    if (event.name === "user.deleted") {
      await invalidateDeletedStateCache(userId)
    }
    logger.info(
      `[revoke-on-ban] ${event.name} user ${userId}: purged ${purged} refresh token(s), denylisted JWTs, invalidated caches`
    )
  } catch (error) {
    logger.error(
      `[revoke-on-ban] failed for ${userId}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: ["user.banned", "user.unbanned", "user.deleted"],
}
