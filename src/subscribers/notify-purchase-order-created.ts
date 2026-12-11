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

const EVENT = "pom.purchase_order.created"

/**
 * pom.purchase_order.created → broadcast Direct to all admins.
 *
 * In future iterations this should narrow to the configured approver(s) for
 * the PO's amount tier; broadcast is the Phase 1 placeholder.
 *
 * Workflow id in Novu: `pom-purchase-order-created`.
 */
export default async function notifyPurchaseOrderCreated({
  event,
  container,
}: SubscriberArgs<{ id: string; created_by?: string }>) {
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
          "created_by",
        ],
      })
      .catch(() => null)

    if (!po) {
      logger.warn(
        `[notify-purchase-order-created] PO ${purchaseOrderId} not found, skipping`
      )
      return
    }

    // `created_by` on the PO record is the authoritative actor (event data
    // may not include it depending on emit path). The pipeline excludes the
    // actor from recipients via `candidates.actorUserId`, so the creator
    // never gets notified about their own PO.
    const actorUserId = (po.created_by as string | undefined) ?? event.data?.created_by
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
        deepLink: `/purchase-orders/${po.id}`,
        title: actorName
          ? `${actorName} created purchase order ${poRef}`
          : `New purchase order ${poRef}`,
        description: po.total_amount
          ? `${po.total_amount} ${po.currency ?? ""} pending approval`
          : "Pending approval",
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
      `[notify-purchase-order-created] failed for PO ${purchaseOrderId}: ${(error as Error).message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: POM_EVENTS.PO_CREATED,
}
