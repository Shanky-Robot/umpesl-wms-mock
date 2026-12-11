/**
 * One-shot data migration: widens every existing notification event's
 * `default_channels` to `["in_app", "email"]` so org admins can route to
 * either via the UI. Idempotent — skips events whose `default_channels`
 * already cover the target set.
 *
 * Reason this exists: the original F2.1 seed declared each event with
 * `default_channels: ["in_app"]`. The registry's update validator rejects
 * `available_channels` updates that aren't a subset of `default_channels`,
 * so the UI couldn't enable email even when the org wanted to. The seed
 * has been corrected for new events; this script catches existing rows.
 *
 * Usage:
 *   docker compose exec medusa-dev npx medusa exec ./src/scripts/expand-event-channels.ts
 */

import { ExecArgs } from "@medusajs/framework/types"

import {
  NOTIFICATION_REGISTRY_MODULE,
  type NotificationRegistryModuleService,
} from "@cortex/notification-registry"
import type { Logger, MedusaContainer } from "@medusajs/framework/types"

const TARGET_CHANNELS = ["in_app", "email"] as const

export default async function expand({ container }: ExecArgs): Promise<void> {
  const svc = container.resolve(
    NOTIFICATION_REGISTRY_MODULE,
  ) as NotificationRegistryModuleService
  const logger = safeResolve<Logger>(container, "logger")

  logger?.info?.("[expand-event-channels] starting…")

  const events = await svc.listNotificationEvents({}, { take: 500 })

  let updated = 0
  let skipped = 0
  for (const event of events) {
    // `default_channels` is a json column: Medusa's DML types it as an object,
    // but it stores an array of channel names.
    const stored: unknown = event.default_channels
    const current = new Set<string>(
      Array.isArray(stored)
        ? stored.filter((c): c is string => typeof c === "string")
        : [],
    )
    const targetSet = new Set<string>(TARGET_CHANNELS)
    // Skip if every target channel is already present.
    const allCovered = [...targetSet].every((c) => current.has(c))
    if (allCovered) {
      logger?.info?.(
        `[expand-event-channels] skip ${event.event_key} (already covers in_app+email)`,
      )
      skipped++
      continue
    }
    // Union of current + target — never narrows the catalog.
    const next = Array.from(new Set([...current, ...targetSet]))
    await svc.updateNotificationEvents({
      selector: { id: event.id },
      // Same json-column typing as above — the stored value is an array.
      data: { default_channels: next as unknown as Record<string, unknown> },
    })
    logger?.info?.(
      `[expand-event-channels] expanded ${event.event_key}: ${JSON.stringify(
        [...current],
      )} → ${JSON.stringify(next)}`,
    )
    updated++
  }

  // Bust caches so the next /admin/notification-config request sees the new
  // default_channels and the UI can render the email chip as toggleable.
  bustRegistryCaches(svc)

  logger?.info?.(
    `[expand-event-channels] done — updated ${updated} event(s), skipped ${skipped}.`,
  )
}

/** Resolve `key`, or null when it is not registered. */
function safeResolve<T>(container: MedusaContainer, key: string): T | null {
  try {
    return container.resolve<T>(key)
  } catch {
    return null
  }
}

/**
 * Clear the registry service's in-memory caches. `bustCaches` is private on
 * the service; this one-off operational script calls it deliberately so the
 * admin UI sees the change without a restart.
 */
function bustRegistryCaches(svc: NotificationRegistryModuleService): void {
  const internal = svc as unknown as { bustCaches?: () => void }
  if (typeof internal.bustCaches === "function") {
    internal.bustCaches()
  }
}
