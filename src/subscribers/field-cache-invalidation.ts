import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { cerbosFieldAuthService } from "../services/authorization/cerbos-field-auth.service"

/**
 * Invalidates Redis-cached field permissions when user roles or
 * permissions change, ensuring users always see up-to-date field access.
 */
export default async function fieldCacheInvalidationHandler({
  event: { name, data },
}: SubscriberArgs<{ id?: string; userId?: string; roleId?: string }>) {
  try {
    switch (name) {
      case "user.role_updated":
      case "user.updated": {
        const userId = data.userId || data.id
        if (userId) {
          console.log(`[CacheInvalidation] User updated: ${userId}`)
          await cerbosFieldAuthService.invalidateUserCache(userId)
        }
        break
      }

      case "role.updated":
      case "role.permission_updated": {
        console.log(
          `[CacheInvalidation] Role/permission updated, clearing all field caches`,
        )
        await cerbosFieldAuthService.invalidateAllCache()
        break
      }

      default:
        break
    }
  } catch (error) {
    console.error("[CacheInvalidation] Failed to invalidate cache:", error)
  }
}

export const config: SubscriberConfig = {
  event: [
    "user.role_updated",
    "user.updated",
    "role.updated",
    "role.permission_updated",
  ],
}
