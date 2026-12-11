import type { MedusaContainer } from "@medusajs/framework/types"
import { DomainTransaction } from "./domain-transaction"
import type EventStoreModuleService from "../modules/event-store/service"
import { jobQueue } from "./job-queue"
import { OUTBOX_QUEUE, OUTBOX_JOB } from "../modules/event-store/types"
import { logger } from "./logger"
import type { EventMetadata } from "../modules/event-store/types"
import { errorMessage } from "./errors"

/**
 * Wraps a unit of work in a database transaction.
 * Events added via ctx.addEvent() are written atomically to the event store
 * and outbox. After the DB transaction commits, a BullMQ job is enqueued per
 * outbox entry so the worker can emit to the Medusa EventBus.
 *
 * If BullMQ enqueue fails (e.g. Redis is down), the outbox entry remains
 * unpublished and the fallback poller (src/jobs/outbox-worker.ts) will
 * re-enqueue it on its next cycle.
 */
export async function withDomainTransaction<T>(
  container: MedusaContainer,
  metadata: EventMetadata,
  work: (ctx: DomainTransaction) => Promise<T>,
): Promise<T> {
  const eventStoreService = container.resolve<EventStoreModuleService>(
    "eventStoreModuleService",
  )
  // Medusa's internal manager handle; not part of the service's public type.
  const manager =
    (eventStoreService as { __manager__?: unknown }).__manager__ ?? undefined

  const ctx = new DomainTransaction(
    manager,
    eventStoreService,
    eventStoreService,
    metadata,
  )

  const result = await work(ctx)
  const outboxEntryIds = await ctx.commitEvents()

  // Post-commit: enqueue BullMQ dispatch jobs. Using jobId = outboxEntryId
  // ensures BullMQ deduplicates if the fallback poller races with us.
  for (const outboxEntryId of outboxEntryIds) {
    try {
      await jobQueue.enqueue(
        OUTBOX_QUEUE,
        OUTBOX_JOB,
        { outboxEntryId },
        { jobId: outboxEntryId },
      )
    } catch (err: unknown) {
      // Non-fatal: fallback poller will recover this entry.
      logger.warn("Failed to enqueue outbox BullMQ job — fallback poller will retry", {
        outbox_id: outboxEntryId,
        error: errorMessage(err),
      })
    }
  }

  return result
}
