import { Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { jobQueue } from "../lib/job-queue"
import { OUTBOX_QUEUE, OUTBOX_JOB } from "../modules/event-store/types"
import type { OutboxJobData } from "../modules/event-store/types"
import { logger } from "../lib/logger"
import type EventStoreModuleService from "../modules/event-store/service"
import type { IEventBusModuleService } from "@medusajs/framework/types"

/**
 * Medusa startup loader — registers the outbox dispatch processor.
 *
 * The job queue (BullMQ or any other implementation) calls this processor
 * for each outbox entry that needs to be delivered to the Medusa EventBus.
 * Retries with exponential backoff are handled by the job queue adapter.
 *
 * This loader imports nothing from BullMQ — it depends only on IJobQueue.
 */
export default async function outboxWorkerLoader(
  container: MedusaContainer,
): Promise<void> {
  logger.info("[OutboxWorker] Loader starting")

  let eventStoreService: EventStoreModuleService
  let eventBusService: IEventBusModuleService
  try {
    eventStoreService = container.resolve<EventStoreModuleService>("eventStoreModuleService")
  } catch (err) {
    logger.error(
      `[OutboxWorker] Failed to resolve eventStoreModuleService: ${(err as Error).message}`
    )
    throw err
  }
  try {
    eventBusService = container.resolve<IEventBusModuleService>(Modules.EVENT_BUS)
  } catch (err) {
    logger.error(
      `[OutboxWorker] Failed to resolve EVENT_BUS (Modules.EVENT_BUS=${String(Modules.EVENT_BUS)}): ${(err as Error).message}`
    )
    throw err
  }

  jobQueue.registerProcessor<OutboxJobData>(
    OUTBOX_QUEUE,
    OUTBOX_JOB,
    async ({ outboxEntryId }) => {
      const outboxEntry = await eventStoreService.retrieveEventOutboxEntry(outboxEntryId)

      if (!outboxEntry) {
        logger.warn("[OutboxWorker] Outbox entry not found, skipping", { outboxEntryId })
        return
      }

      if (outboxEntry.published) {
        logger.debug("[OutboxWorker] Entry already published, skipping", { outboxEntryId })
        return
      }

      const storeEntry = await eventStoreService.retrieveEventStoreEntry(
        outboxEntry.event_store_entry_id,
      )

      await eventBusService.emit({
        name: storeEntry.event_type,
        data: {
          aggregate_id: storeEntry.aggregate_id,
          aggregate_type: storeEntry.aggregate_type,
          ...storeEntry.event_data,
        },
      })

      await eventStoreService.markPublished(outboxEntryId)

      logger.info("[OutboxWorker] Outbox entry published", {
        outbox_id: outboxEntryId,
        event_type: storeEntry.event_type,
        latency_ms: Date.now() - new Date(outboxEntry.created_at).getTime(),
      })
    },
  )

  logger.info("[OutboxWorker] Outbox processor registered")
}
