/**
 * One-off cleanup: removes notification events + sections that were seeded
 * earlier but no longer belong in Cortex's bootstrap set. Runs after
 * seed-notification-registry.ts has its hardcoded list trimmed and you need
 * the prior rows out of the live DB.
 *
 * Bypasses `deleteNotificationEventWithGuard`'s is_seeded check by calling
 * the raw `softDeleteNotificationEvents` / `softDeleteNotificationSections`
 * directly — appropriate for a dev/migration script, not for runtime
 * admin paths.
 *
 * Safe to re-run: skips rows that aren't found.
 *
 * Usage:
 *   docker compose exec medusa-dev npx medusa exec ./src/scripts/cleanup-orphan-notifications.ts
 */

import { ExecArgs } from "@medusajs/framework/types"

import {
  NOTIFICATION_REGISTRY_MODULE,
  type NotificationRegistryModuleService,
} from "@cortex/notification-registry"
import type { Logger, MedusaContainer } from "@medusajs/framework/types"

// Events to nuke (were seeded under the old e-commerce assumption).
const ORPHAN_EVENT_KEYS = [
  "order.placed",
  "order.canceled",
  "inventory.low_stock",
]

// Sections to nuke once their events are gone. Each section is only deleted
// if it has no remaining events — otherwise we'd be orphaning rows.
const ORPHAN_SECTION_KEYS = ["orders", "inventory"]

export default async function cleanup({ container }: ExecArgs): Promise<void> {
  const svc = container.resolve(
    NOTIFICATION_REGISTRY_MODULE,
  ) as NotificationRegistryModuleService
  const logger = safeResolve<Logger>(container, "logger")

  logger?.info?.("[cleanup-orphan-notifications] starting…")

  // ── Events ─────────────────────────────────────────────────────────
  let removedEvents = 0
  for (const key of ORPHAN_EVENT_KEYS) {
    const rows = (await svc.listNotificationEvents(
      { event_key: key },
      { take: 1 },
    )) as Array<{ id: string; event_key: string }>
    if (!rows[0]) {
      logger?.info?.(`[cleanup] event "${key}" not present, skipping`)
      continue
    }
    await svc.softDeleteNotificationEvents([rows[0].id])
    removedEvents++
    logger?.info?.(`[cleanup] deleted event "${key}" (${rows[0].id})`)
  }

  // ── Sections ────────────────────────────────────────────────────────
  let removedSections = 0
  for (const key of ORPHAN_SECTION_KEYS) {
    const rows = (await svc.listNotificationSections(
      { key },
      { take: 1 },
    )) as Array<{ id: string; key: string }>
    if (!rows[0]) {
      logger?.info?.(`[cleanup] section "${key}" not present, skipping`)
      continue
    }
    // Make sure no events still reference this section before deleting.
    const eventsInSection = (await svc.listNotificationEvents(
      { section_id: rows[0].id },
      { take: 1 },
    )) as Array<{ id: string }>
    if (eventsInSection.length > 0) {
      logger?.warn?.(
        `[cleanup] section "${key}" still has events; not deleting`,
      )
      continue
    }
    await svc.softDeleteNotificationSections([rows[0].id])
    removedSections++
    logger?.info?.(`[cleanup] deleted section "${key}" (${rows[0].id})`)
  }

  // Bust the service-level caches so the next /admin/notification-config
  // pull doesn't return phantom rows from in-memory caches.
  bustRegistryCaches(svc)

  logger?.info?.(
    `[cleanup-orphan-notifications] done — removed ${removedEvents} event(s) and ${removedSections} section(s).`,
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
 * admin UI doesn't show the deleted rows from cache.
 */
function bustRegistryCaches(svc: NotificationRegistryModuleService): void {
  const internal = svc as unknown as { bustCaches?: () => void }
  if (typeof internal.bustCaches === "function") {
    internal.bustCaches()
  }
}
