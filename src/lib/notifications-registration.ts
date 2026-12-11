/**
 * Entry point for this app's notification registration.
 *
 * `src/loaders/notifications.ts` holds the registration itself (the event →
 * Cerbos-permission map, the permitted resource bindings, the DB-defined
 * events, and the Novu Bridge handshake), but Medusa never executes it:
 * project-level loaders are not auto-discovered on v2.13. See
 * `src/jobs/outbox-worker.ts:62` — `outbox-bull-worker` and `stock-ledger` work
 * around the same gap.
 *
 * The failure was silent by construction. An event with no registry entry is
 * *designed* to deliver to nobody, so an unregistered process looks exactly
 * like a correctly-configured one with no eligible recipients: subscribers
 * early-return on `getEventPermissionEntry()`, `notify()` drops everyone, and
 * no error is raised anywhere.
 *
 * So every notify-* subscriber calls this first. The plugin's
 * `ensureNotificationsRegistered()` runs the work once per process and hands
 * concurrent callers the same promise.
 */

import type { MedusaContainer } from "@medusajs/framework/types"
import { ensureNotificationsRegistered } from "@cortex/notifications"

import { registerNotifications } from "../loaders/notifications"
import { logger } from "./logger"

/**
 * Register this app's notification wiring if it hasn't been registered yet.
 * Safe and cheap to call on every dispatch: after the first call it resolves
 * an already-settled promise.
 */
export function ensureRegistered(
  container: MedusaContainer,
): Promise<void> {
  return ensureNotificationsRegistered(container, async () => {
    await registerNotifications({ container })
    logger.info("[notifications] registration complete")
  })
}
