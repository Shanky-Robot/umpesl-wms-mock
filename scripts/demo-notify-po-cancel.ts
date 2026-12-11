/**
 * demo-notify-po-cancel.ts — emit a `pom.purchase_order.cancelled`
 * event so the notification dispatch pipeline runs end-to-end without
 * actually changing the PO's database status.
 *
 * What happens after the emit:
 *   1. The `notify-purchase-order-cancelled` subscriber wakes up,
 *      fetches the PO (or skips silently if the id doesn't resolve),
 *      and calls `notify()`.
 *   2. `notify()` filters the candidate user set through Cerbos
 *      (`purchase_order:read`), then org config, then per-user
 *      channel preferences.
 *   3. `Modules.NOTIFICATION.createNotifications()` inserts one row
 *      per (recipient, channel) into the Medusa `notification` table.
 *   4. The bell drawer + inbox surfaces the new rows on their next
 *      refetch (≤30s) — or sooner if the user clicks Refresh.
 *
 * Usage (from cortex-base/):
 *   docker exec cortex-base-medusa-dev sh -c \
 *     "cd /app && npx medusa exec ./scripts/demo-notify-po-cancel.ts <po_id>"
 *
 * If you omit <po_id>, the script picks the most recently-created PO
 * automatically — handy when demoing on a fresh dev DB.
 *
 * Prereqs:
 *   - NOTIFICATIONS_ENABLED=true
 *   - At least one admin user (so the recipient list isn't empty after
 *     the Cerbos filter)
 *   - At least one PO row (only when no id is passed; the script
 *     prints a friendly error otherwise)
 */

import { Modules } from "@medusajs/framework/utils"
import type { ExecArgs } from "@medusajs/framework/types"

import { POM_MODULE } from "../src/modules/pom"
import { POM_EVENTS } from "../src/modules/pom/types"

export default async function demoNotifyPoCancel({
  container,
  args,
}: ExecArgs): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const logger = container.resolve("logger") as any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pom = container.resolve(POM_MODULE) as any
  const eventBus = container.resolve(Modules.EVENT_BUS)

  // Resolve a target PO — either the one the operator named on the CLI
  // or, when no id is passed, the most recent one in the DB.
  let purchaseOrderId = args?.[0]
  if (!purchaseOrderId) {
    const recent = (await pom.listPurchaseOrders(
      {},
      { order: { created_at: "DESC" }, take: 1 },
    )) as Array<{ id: string; po_number?: string | null }>
    if (!recent[0]) {
      logger?.error?.(
        "[demo] No purchase orders found — create at least one PO before running this script.",
      )
      return
    }
    purchaseOrderId = recent[0].id
    logger?.info?.(
      `[demo] No PO id passed — using most recent: ${purchaseOrderId} (${recent[0].po_number ?? "no #"})`,
    )
  }

  // Fetch a few fields so the event payload looks realistic — the
  // subscriber will re-fetch via the POM service to get the full
  // record, but having `po_number` in the event makes the dev logs
  // easier to read.
  const po = (await pom.retrievePurchaseOrder(purchaseOrderId).catch(() => null)) as
    | { id: string; po_number?: string | null; vendor_id?: string | null }
    | null

  if (!po) {
    logger?.error?.(
      `[demo] PO ${purchaseOrderId} not found. Pass a valid id or omit to use the most recent one.`,
    )
    return
  }

  logger?.info?.(
    `[demo] Emitting ${POM_EVENTS.PO_CANCELLED} for ${po.po_number ?? po.id}…`,
  )

  await eventBus.emit({
    name: POM_EVENTS.PO_CANCELLED,
    data: {
      id: po.id,
      po_number: po.po_number,
      vendor_id: po.vendor_id,
      reason: "Demo cancel — triggered by demo-notify-po-cancel.ts",
      cancelled_by: undefined,
      cancelled_at: new Date().toISOString(),
    },
  })

  logger?.info?.(
    `[demo] Event emitted. The subscriber should fire shortly — watch the bell badge in the admin UI or the medusa-dev logs.`,
  )
}
