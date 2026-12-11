/**
 * test-novu-emit.ts — emit a notification event through the Medusa EventBus,
 * exercising the full path: EventBus → subscriber → lib/novu.ts → Novu API.
 *
 * Usage (from cortex-base/):
 *   pnpm exec medusa exec ./scripts/test-novu-emit.ts <event> [entityId]
 *
 * Examples:
 *   pnpm exec medusa exec ./scripts/test-novu-emit.ts pom.purchase_order.created po_01J...
 *   pnpm exec medusa exec ./scripts/test-novu-emit.ts inventory.low_stock
 *   pnpm exec medusa exec ./scripts/test-novu-emit.ts user.mentioned
 *
 * For PO events the entity must already exist (subscribers fetch the
 * record). For inventory.low_stock / user.mentioned the script provides a
 * synthetic payload — the subscriber doesn't look anything up.
 *
 * Prereqs:
 *   - NOTIFICATIONS_ENABLED=true
 *   - NOVU_SECRET_KEY set
 *   - At least one Medusa admin user exists (so the recipient list isn't empty)
 *   - The matching workflow exists in the Novu dashboard
 */

import { Modules } from "@medusajs/framework/utils"
import type { ExecArgs } from "@medusajs/framework/types"

const FAKE_PAYLOADS: Record<string, Record<string, unknown>> = {
  "inventory.low_stock": {
    inventoryItemId: "iitem_test_01",
    sku: "TSHIRT-RED-M",
    locationId: "sloc_main",
    available: 3,
    threshold: 10,
    productTitle: "Test T-Shirt (Red, M)",
  },
  "user.mentioned": {
    mentionedUserId: "REPLACE_WITH_USER_ID",
    actorUserId: "REPLACE_WITH_ACTOR_ID",
    entityType: "order",
    entityId: "ord_test_01",
    excerpt: "@you can you confirm the delivery date?",
    deepLink: "/admin/orders/ord_test_01",
  },
}

export default async function testNovuEmit({
  container,
  args,
}: ExecArgs) {
  const [eventName, entityId] = args ?? []

  if (!eventName) {
    console.error("Usage: medusa exec ./scripts/test-novu-emit.ts <event> [entityId]")
    process.exit(1)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eventBus = container.resolve(Modules.EVENT_BUS) as any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const logger = container.resolve("logger") as any

  let data: Record<string, unknown>

  if (FAKE_PAYLOADS[eventName]) {
    data = FAKE_PAYLOADS[eventName]
    if (eventName === "user.mentioned") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const userService = container.resolve("user") as any
      const users = await userService.listUsers({}, { take: 2, select: ["id"] })
      if (!users.length) {
        console.error("Need at least one admin user. Create one first.")
        process.exit(1)
      }
      data.mentionedUserId = users[0].id
      data.actorUserId = users[1]?.id ?? users[0].id
    }
  } else if (entityId) {
    data = { id: entityId }
  } else {
    console.error(
      `Event "${eventName}" requires an entityId. Pass it as the second argument.`
    )
    process.exit(1)
  }

  logger.info(`[test-novu-emit] emitting ${eventName} with data ${JSON.stringify(data)}`)

  await eventBus.emit({ name: eventName, data })

  // Give the subscriber + Novu round-trip a beat to land before the script exits.
  await new Promise((r) => setTimeout(r, 1500))

  logger.info(
    `[test-novu-emit] done. Open the dashboard drawer to verify (or run docker logs novu-api).`
  )
}
