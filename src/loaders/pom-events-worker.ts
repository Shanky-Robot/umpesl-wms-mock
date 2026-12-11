import type { MedusaContainer } from "@medusajs/framework/types"
import { POM_EVENTS, POM_EVENTS_QUEUE } from "../modules/pom/types"
import { jobQueue } from "../lib/job-queue"
import { logger } from "../lib/logger"

/**
 * Processors for all POM domain events.
 *
 * Each processor runs inside the job queue worker with automatic retry on
 * failure. To add a new action for a POM event, add a registerProcessor call
 * in `registerPomEventProcessors` — the subscriber and queue infrastructure
 * require no changes.
 *
 * ⚠️ Medusa v2 does NOT execute `src/loaders/*`, so the default export below
 * never runs at startup. Until 2026-10 that meant every PO event the
 * subscriber queued sat in Redis (`bull:pom-events:wait`) forever. The real
 * entry point is `ensurePomEventProcessors()`, called by the
 * `pom-purchase-order` subscriber before each enqueue — the same lazy pattern
 * as the outbox worker and notifications registration.
 *
 * This file imports nothing from BullMQ — it depends only on IJobQueue.
 */

/**
 * Payload of a purchase-order domain event, as the POM workflows emit it. Only
 * `id` is always present; the rest depend on the event.
 */
interface PoEventData {
  id: string
  po_number?: string
  approved_by?: string
  rejected_by?: string
  rejection_reason?: string
}

let registered = false

/**
 * Register the POM event processors once per process. Cheap to call on every
 * event: after the first call it returns immediately. Registering also starts
 * the queue's worker, which then drains any jobs queued before it existed.
 */
export function ensurePomEventProcessors(): void {
  if (registered) {
    return
  }
  registerPomEventProcessors()
  registered = true
}

/** Test hook: forget the registration so the next call registers again. */
export function resetPomEventProcessorsForTests(): void {
  registered = false
}

/** Kept for the file's historical shape — Medusa never calls it (see above). */
export default async function pomEventsWorkerLoader(
  _container: MedusaContainer,
): Promise<void> {
  ensurePomEventProcessors()
}

function registerPomEventProcessors(): void {
  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_CREATED, async (data) => {
    logger.info("[POM] Purchase order created", {
      aggregate_id: data.id,
      po_number: data.po_number,
    })
  })

  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_SUBMITTED, async (data) => {
    logger.info("[POM] Purchase order submitted for approval", {
      aggregate_id: data.id,
      po_number: data.po_number,
    })
  })

  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_APPROVED, async (data) => {
    logger.info("[POM] Purchase order approved", {
      aggregate_id: data.id,
      approved_by: data.approved_by,
    })
  })

  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_REJECTED, async (data) => {
    logger.info("[POM] Purchase order rejected", {
      aggregate_id: data.id,
      rejected_by: data.rejected_by,
      reason: data.rejection_reason,
    })
  })

  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_CANCELLED, async (data) => {
    logger.info("[POM] Purchase order cancelled", { aggregate_id: data.id })
  })

  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_AMENDED, async (data) => {
    logger.info("[POM] Purchase order amended", { aggregate_id: data.id })
  })

  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_DELIVERED, async (data) => {
    logger.info("[POM] Purchase order fully delivered", { aggregate_id: data.id })
  })

  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_PARTIALLY_DELIVERED, async (data) => {
    logger.info("[POM] Purchase order partially delivered", { aggregate_id: data.id })
  })

  jobQueue.registerProcessor<PoEventData>(POM_EVENTS_QUEUE, POM_EVENTS.PO_CLOSED, async (data) => {
    logger.info("[POM] Purchase order closed", { aggregate_id: data.id })
  })

  logger.info("[POM] Event processors registered", { queue: POM_EVENTS_QUEUE })
}
