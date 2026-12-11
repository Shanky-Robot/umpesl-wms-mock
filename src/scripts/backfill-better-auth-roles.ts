import { Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"
import type { MedusaContainer } from "@medusajs/framework/types"

/**
 * C.3 — one-time backfill of the better-auth `auth_identity.role` column from
 * UAM for EVERY existing user.
 *
 * The `sync-role-to-better-auth` subscriber keeps the column current going
 * forward, but only fires on role CHANGES after it ships — pre-existing users
 * (and any assigned through non-event paths such as the super-admin seed or
 * invite-acceptance) still carry a stale/absent column. Run this once on deploy
 * to converge them.
 *
 * Idempotent: `applyUserRolesFromUam` skips identities already at the target and
 * is a no-op for users without a better-auth identity, so re-running is safe.
 *
 * Usage: `npx medusa exec ./src/scripts/backfill-better-auth-roles.ts`
 */
export default async function backfillBetterAuthRoles({
  container,
}: {
  container: MedusaContainer
}): Promise<void> {
  const logger = container.resolve("logger")

  const authModule = container.resolve(Modules.AUTH) as {
    applyUserRolesFromUam?: (
      medusaUserId: string,
      roleNames: readonly string[]
    ) => Promise<number>
  }
  if (typeof authModule.applyUserRolesFromUam !== "function") {
    logger.warn(
      "[backfill-better-auth-roles] Modules.AUTH is not better-auth-backed; nothing to backfill."
    )
    return
  }

  const uam = container.resolve(UAM_MODULE) as {
    getUserRoleNames: (userId: string) => Promise<string[]>
  }
  const userModule = container.resolve(Modules.USER) as {
    listUsers: (
      filters: Record<string, unknown>,
      config: { take: number; skip: number; select: string[] }
    ) => Promise<Array<{ id: string }>>
  }

  const pageSize = 200
  let skip = 0
  let scanned = 0
  let usersWithChanges = 0
  let identityRowsUpdated = 0

  for (;;) {
    const users = await userModule.listUsers(
      {},
      { take: pageSize, skip, select: ["id"] }
    )
    if (!users.length) {
      break
    }

    for (const user of users) {
      scanned++
      try {
        const roleNames = await uam.getUserRoleNames(user.id)
        const changed = await authModule.applyUserRolesFromUam!(
          user.id,
          roleNames
        )
        if (changed > 0) {
          usersWithChanges++
          identityRowsUpdated += changed
        }
      } catch (error) {
        logger.error(
          `[backfill-better-auth-roles] failed for user ${user.id}: ${
            error instanceof Error ? error.message : String(error)
          }`
        )
      }
    }

    if (users.length < pageSize) {
      break
    }
    skip += pageSize
  }

  logger.info(
    `[backfill-better-auth-roles] done: scanned ${scanned} user(s), ` +
      `updated ${identityRowsUpdated} identity row(s) across ${usersWithChanges} user(s).`
  )
}
