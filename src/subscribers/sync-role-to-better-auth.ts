import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

import { logger } from "../lib/logger"

/**
 * C.3 — one-way UAM → better-auth role mirror.
 *
 * UAM/Cerbos is the sole authority for a user's roles. better-auth keeps its
 * own `auth_identity.role` column, which its admin/organization plugins read;
 * left alone it drifts from UAM. This subscriber projects the current UAM role
 * set onto that column whenever a user's roles change, so better-auth's native
 * checks agree with the source of truth (defence in depth on top of the
 * request-scoped admin bypass).
 *
 * Triggers on both the lightweight cache-invalidation event (`user.role_updated`,
 * `{ userId }`) and the durable outbox domain events (`uam.user_role.assigned`
 * / `uam.user_role.revoked`, `{ user_id }`). Listening to all three gives prompt
 * projection plus guaranteed-delivery backstop; the handler is fully idempotent
 * (it recomputes the entire role set and SETs it), so duplicate/overlapping
 * deliveries converge to the same column value.
 *
 * The WRITE lives in cortex-core: `Modules.AUTH.applyUserRolesFromUam` (the
 * better-auth module) owns its own column and performs the overwrite. This host
 * subscriber only bridges the two isolated modules — it reads the role names
 * from UAM (which better-auth cannot resolve) and hands them to the auth module.
 *
 * Best-effort + idempotent: a failure here is logged and swallowed so it never
 * blocks the role assignment. The session-bridge super-admin stamp and the
 * deploy-time backfill are the backstops.
 */
export default async function syncRoleToBetterAuthHandler({
  event,
  container,
}: SubscriberArgs<{
  userId?: string
  user_id?: string
  aggregate_id?: string
}>): Promise<void> {
  const userId =
    event.data?.userId ?? event.data?.user_id ?? event.data?.aggregate_id
  if (!userId) {
    logger.warn(
      `[sync-role-to-better-auth] ${event.name} received with no user id`
    )
    return
  }

  try {
    const uam = container.resolve(UAM_MODULE) as {
      getUserRoleNames: (userId: string) => Promise<string[]>
    }
    const roleNames = await uam.getUserRoleNames(userId)

    const authModule = container.resolve(Modules.AUTH) as {
      applyUserRolesFromUam?: (
        medusaUserId: string,
        roleNames: readonly string[]
      ) => Promise<number>
    }
    if (typeof authModule.applyUserRolesFromUam !== "function") {
      // Stock @medusajs/auth (no better-auth engine) — nothing to mirror.
      return
    }

    const changed = await authModule.applyUserRolesFromUam(userId, roleNames)
    logger.info(
      `[sync-role-to-better-auth] mirrored ${roleNames.length} UAM role(s) ` +
        `for user ${userId} → better-auth (${changed} identity row(s) updated)`
    )
  } catch (error) {
    logger.error(
      `[sync-role-to-better-auth] failed for ${userId}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: ["user.role_updated", "uam.user_role.assigned", "uam.user_role.revoked"],
}
