import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { POM_EVENTS, POM_EVENTS_QUEUE } from "../modules/pom/types"
import { jobQueue } from "../lib/job-queue"
import { ensurePomEventProcessors } from "../loaders/pom-events-worker"

/**
 * Thin bridge: receives POM domain events from the Medusa EventBus and hands
 * them off to the job queue for processing with retry guarantees.
 *
 * This subscriber does no real work itself — it only enqueues. The actual
 * business logic lives in the processors in src/loaders/pom-events-worker.ts,
 * which Medusa never registers at startup, so this subscriber registers them
 * (once per process) before enqueuing — otherwise nothing consumes the queue.
 */
export default async function pomPurchaseOrderHandler({
  event: { name, data },
}: SubscriberArgs<Record<string, unknown>>) {
  ensurePomEventProcessors()
  await jobQueue.enqueue(POM_EVENTS_QUEUE, name, data)
}

export const config: SubscriberConfig = {
  event: [
    POM_EVENTS.PO_CREATED,
    POM_EVENTS.PO_SUBMITTED,
    POM_EVENTS.PO_APPROVED,
    POM_EVENTS.PO_REJECTED,
    POM_EVENTS.PO_CANCELLED,
    POM_EVENTS.PO_AMENDED,
    POM_EVENTS.PO_DELIVERED,
    POM_EVENTS.PO_PARTIALLY_DELIVERED,
    POM_EVENTS.PO_CLOSED,
  ],
}
