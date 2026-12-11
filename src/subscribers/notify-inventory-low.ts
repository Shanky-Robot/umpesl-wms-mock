import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  notify,
  getAllAdminUserIds,
  getEventPermissionEntry,
} from "@cortex/notifications"
import { logger } from "../lib/logger"
import { ensureRegistered } from "../lib/notifications-registration"

const EVENT = "inventory.low_stock"

/**
 * inventory.low_stock → fan out Watching-tier to all admins.
 *
 * This is a CUSTOM event — Medusa core does not emit it. Phase 1 expects
 * either a periodic job or a service hook to dispatch:
 *
 *     await eventBus.emit({
 *       name: "inventory.low_stock",
 *       data: { inventoryItemId, sku, locationId, available, threshold },
 *     })
 *
 * See novu-playground/README.md for the recommended emit point.
 *
 * Workflow id in Novu: `inventory-low-stock`.
 */
export default async function notifyInventoryLow({
  event,
  container,
}: SubscriberArgs<{
  inventoryItemId: string
  sku?: string
  locationId?: string
  available: number
  threshold: number
  productTitle?: string
}>) {
  // Medusa never runs project-level loaders, so registration happens here.
  await ensureRegistered(container)

  const entry = getEventPermissionEntry(EVENT)
  if (entry?.source !== "event-bus") return

  const data = event.data
  if (!data?.inventoryItemId) return

  try {
    const adminIds = await getAllAdminUserIds(container)

    await notify({
      event: EVENT,
      payload: {
        inventoryItemId: data.inventoryItemId,
        sku: data.sku,
        locationId: data.locationId,
        available: data.available,
        threshold: data.threshold,
        deepLink: `/inventory/${data.inventoryItemId}`,
        title: `Low stock: ${data.sku ?? data.productTitle ?? data.inventoryItemId}`,
        description: `${data.available} units left (threshold ${data.threshold})`,
      },
      candidates: {
        userIds: adminIds,
        entityId: data.inventoryItemId,
      },
      container,
    })
  } catch (error) {
    logger.error(
      `[notify-inventory-low] failed for item ${data.inventoryItemId}: ${(error as Error).message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: "inventory.low_stock",
}
