import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { POM_MODULE } from "../modules/pom"
import { POM_EVENTS } from "../modules/pom/types"
import {
  notify,
  getAllAdminUserIds,
  resolveActor,
  getEventPermissionEntry,
} from "@cortex/notifications"
import { logger } from "../lib/logger"
import { ensureRegistered } from "../lib/notifications-registration"
import type POMService from "../modules/pom/service"

const EVENT = "pom.purchase_order.cancelled"

/**
 * pom.purchase_order.cancelled → notify admins (filtered through Cerbos
 * `purchase_order:read` + org config + user prefs).
 *
 * Workflow id in Novu: `pom-purchase-order-cancelled` (must match the
 * workflow created in the Novu UI).
 */
export default async function notifyPurchaseOrderCancelled({
  event,
  container,
}: SubscriberArgs<{ id: string; cancelled_by?: string }>) {
  // Medusa never runs project-level loaders, so registration happens here.
  await ensureRegistered(container)

  const entry = getEventPermissionEntry(EVENT)
  if (entry?.source !== "event-bus") return

  const purchaseOrderId = event.data?.id
  if (!purchaseOrderId) return

  try {
    const pomService = container.resolve<POMService>(POM_MODULE)
    const po = await pomService
      .retrievePurchaseOrder(purchaseOrderId, {
        select: [
          "id",
          "po_number",
          "total_amount",
          "currency",
          "status",
          "supplier_id",
          "cancellation_reason",
          "cancelled_at",
          "metadata",
        ],
      })
      .catch(() => null)

    if (!po) {
      logger.warn(
        `[notify-purchase-order-cancelled] PO ${purchaseOrderId} not found, skipping`
      )
      return
    }

    // POM service stores cancelled_by in metadata (no top-level column for it
    // on the model). Fall back to event payload.
    const meta = (po.metadata as Record<string, unknown> | null) ?? {}
    const actorUserId =
      (meta.cancelled_by as string | undefined) ?? event.data?.cancelled_by
    const actor = await resolveActor(container, actorUserId)

    const adminIds = await getAllAdminUserIds(container)
    const poRef = po.po_number ?? po.id
    const actorName = actor?.name

    await notify({
      event: EVENT,
      payload: {
        purchaseOrderId: po.id,
        poNumber: po.po_number,
        totalAmount: po.total_amount,
        currency: po.currency,
        status: po.status,
        supplierId: po.vendor_id,
        cancellationReason: po.cancellation_reason,
        cancelledAt: po.cancelled_at,
        deepLink: `/purchase-orders/${po.id}`,
        title: actorName
          ? `${actorName} cancelled purchase order ${poRef}`
          : `Purchase order ${poRef} cancelled`,
        description: po.cancellation_reason
          ? `Reason: ${po.cancellation_reason}`
          : po.total_amount
            ? `${po.total_amount} ${po.currency ?? ""} cancelled`
            : "Purchase order cancelled",
        actor: actor
          ? { name: actor.name, initials: actor.initials }
          : undefined,
      },
      candidates: {
        userIds: adminIds,
        actorUserId,
        entityId: po.id,
      },
      container,
    })
  } catch (error) {
    logger.error(
      `[notify-purchase-order-cancelled] failed for PO ${purchaseOrderId}: ${(error as Error).message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: POM_EVENTS.PO_CANCELLED,
}
