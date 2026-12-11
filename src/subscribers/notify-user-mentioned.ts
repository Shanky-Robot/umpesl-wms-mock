import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { notify, getEventPermissionEntry } from "@cortex/notifications"
import { logger } from "../lib/logger"
import { ensureRegistered } from "../lib/notifications-registration"

const EVENT = "user.mentioned"

/**
 * user.mentioned → Direct-tier notification to the mentioned user.
 *
 * CUSTOM event. Emit when an admin tags another user in a comment, note, or
 * mention surface (none ship in Phase 1). Expected payload:
 *
 *     await eventBus.emit({
 *       name: "user.mentioned",
 *       data: {
 *         mentionedUserId,        // the user being notified
 *         actorUserId,            // who tagged them
 *         entityType,             // e.g. "order", "purchase_order"
 *         entityId,
 *         excerpt,                // surrounding comment text
 *         deepLink,               // route to the comment surface
 *       },
 *     })
 *
 * Workflow id in Novu: `user-mentioned`.
 */
export default async function notifyUserMentioned({
  event,
  container,
}: SubscriberArgs<{
  mentionedUserId: string
  actorUserId?: string
  entityType: string
  entityId: string
  excerpt?: string
  deepLink?: string
}>) {
  // Medusa never runs project-level loaders, so registration happens here.
  await ensureRegistered(container)

  const entry = getEventPermissionEntry(EVENT)
  if (entry?.source !== "event-bus") return

  const data = event.data
  if (!data?.mentionedUserId) return

  try {
    await notify({
      event: EVENT,
      payload: {
        actorUserId: data.actorUserId,
        entityType: data.entityType,
        entityId: data.entityId,
        excerpt: data.excerpt,
        preview: data.excerpt,
        deepLink: data.deepLink ?? `/${data.entityType}s/${data.entityId}`,
        title: `You were mentioned in ${data.entityType} ${data.entityId}`,
        description: data.excerpt,
      },
      candidates: {
        userIds: [data.mentionedUserId],
        actorUserId: data.actorUserId,
        entityId: data.mentionedUserId,
      },
      container,
    })
  } catch (error) {
    logger.error(
      `[notify-user-mentioned] failed for ${data.mentionedUserId}: ${(error as Error).message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: "user.mentioned",
}
