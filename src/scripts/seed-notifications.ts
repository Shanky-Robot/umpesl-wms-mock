/**
 * Seed the notification registry with THIS app's sections + events (Epic E.7).
 *
 * The generic idempotent upsert mechanism lives in the plugin
 * (`seedNotificationRegistry`); this wrapper supplies the consumer-specific
 * data (migrated from the retired `seed-notification-registry.ts`). Re-runnable.
 *
 *   docker compose exec medusa-dev npx medusa exec ./src/scripts/seed-notifications.ts
 */

import type { ExecArgs } from "@medusajs/framework/types"
import { seedNotificationRegistry } from "@cortex/notifications"

export default async function seed({ container }: ExecArgs): Promise<void> {
  await seedNotificationRegistry(container, {
    sections: [
      { key: "team", label: "Team", display_order: 1 },
      { key: "procurement", label: "Procurement", display_order: 2 },
      { key: "inventory", label: "Inventory", display_order: 3 },
      { key: "mimir", label: "Mimir", display_order: 4 },
    ],
    events: [
      {
        event_key: "user.mentioned",
        label: "You were mentioned",
        section_key: "team",
        default_type: "comment",
        // No cerbos_resource_kind: mentions bypass the recipient filter, since
        // the actor explicitly tagged one user. Was "user", which is not a
        // Cerbos resource kind and therefore always denied. See the loader.
        source: "event-bus",
      },
      {
        event_key: "pom.purchase_order.created",
        label: "Purchase order created",
        section_key: "procurement",
        default_type: "status",
        cerbos_resource_kind: "purchase_order",
        source: "event-bus",
      },
      {
        event_key: "pom.purchase_order.cancelled",
        label: "Purchase order cancelled",
        section_key: "procurement",
        default_type: "status",
        cerbos_resource_kind: "purchase_order",
        source: "event-bus",
      },
      {
        event_key: "inventory.low_stock",
        label: "Low stock",
        section_key: "inventory",
        default_type: "system",
        // `inventory_item` is not a Cerbos resource kind; `item_profile` is the
        // item-level gate. See the loader for the full reasoning.
        cerbos_resource_kind: "item_profile",
        source: "event-bus",
      },
      {
        event_key: "mimir.frd.ingested",
        label: "FRD ingested and ready for review",
        section_key: "mimir",
        default_type: "status",
        cerbos_resource_kind: "mimir_frd_draft",
        source: "event-bus",
      },
      {
        event_key: "mimir.frd.decomposed",
        label: "FRD decomposition complete",
        section_key: "mimir",
        default_type: "status",
        cerbos_resource_kind: "mimir_frd_draft",
        source: "event-bus",
      },
      {
        event_key: "mimir.frd.committed",
        label: "FRD tasks committed to ClickUp",
        section_key: "mimir",
        default_type: "status",
        cerbos_resource_kind: "mimir_frd_draft",
        source: "event-bus",
      },
      {
        event_key: "mimir.frd.failed",
        label: "FRD processing failed",
        section_key: "mimir",
        default_type: "status",
        cerbos_resource_kind: "mimir_frd_draft",
        source: "event-bus",
      },
    ],
  })
}
