import { Modules } from "@medusajs/framework/utils"
import { jobQueue } from "../lib/job-queue"
import { OUTBOX_QUEUE, OUTBOX_JOB } from "../modules/event-store/types"
import { logger } from "../lib/logger"
import type { OutboxJobData, OutboxWorkerConfig } from "../modules/event-store/types"
import { errorMessage } from "../lib/errors"
import type EventStoreModuleService from "../modules/event-store/service"
import type { MedusaContainer } from "@medusajs/framework/types"

const STALE_THRESHOLD_MS = 30_000

/**
 * Re-enqueue any outbox entries that were not picked up by BullMQ — e.g.
 * because Redis was unavailable at commit time or the process crashed between
 * DB commit and BullMQ enqueue.
 *
 * This is a recovery path only. Normal dispatch goes through BullMQ directly
 * from withDomainTransaction. Using jobId = outboxEntryId ensures BullMQ
 * deduplicates entries that already have a pending job.
 *
 * Exported for unit testing — the scheduled job calls this on each cycle.
 */
export async function processOutboxBatch(
  outboxService: EventStoreModuleService,
  config: OutboxWorkerConfig,
): Promise<void> {
  const entries = await outboxService.fetchUnpublishedBatch(config.batchSize)
  if (entries.length === 0) return

  const now = Date.now()
  const stale = entries.filter(
    (e) => now - new Date(e.created_at).getTime() > STALE_THRESHOLD_MS,
  )

  if (stale.length === 0) return

  logger.warn("Outbox fallback poller found stale entries — re-enqueuing", {
    count: stale.length,
  })

  for (const entry of stale) {
    try {
      await jobQueue.enqueue(
        OUTBOX_QUEUE,
        OUTBOX_JOB,
        { outboxEntryId: entry.id },
        { jobId: entry.id },
      )
      logger.debug("[OutboxFallback] Re-enqueued stale outbox entry", {
        outbox_id: entry.id,
        event_store_entry_id: entry.event_store_entry_id,
        age_ms: now - new Date(entry.created_at).getTime(),
      })
    } catch (err: unknown) {
      logger.error("[OutboxFallback] Failed to re-enqueue stale entry", {
        outbox_id: entry.id,
        error: errorMessage(err),
      })
    }
  }
}

/**
 * Idempotent registration of the BullMQ worker that consumes the `outbox`
 * queue. The original `src/loaders/outbox-bull-worker.ts` is never executed
 * (Medusa v2.13 doesn't auto-discover project-level loaders, and module
 * loaders run before the module's own service is registered — chicken/egg).
 *
 * The cron-job entrypoint below has full global container access, so we
 * piggy-back the registration on it. `jobQueue.registerProcessor` is
 * idempotent (it only spins up a Worker the first time per queue), so
 * calling this every poll cycle is safe and free.
 */
function ensureOutboxWorkerRegistered(container: MedusaContainer): void {
  const outboxService = container.resolve("eventStoreModuleService")
  const eventBusService = container.resolve(Modules.EVENT_BUS)

  jobQueue.registerProcessor<OutboxJobData>(
    OUTBOX_QUEUE,
    OUTBOX_JOB,
    async ({ outboxEntryId }) => {
      const outboxEntry =
        await outboxService.retrieveEventOutboxEntry(outboxEntryId)
      if (!outboxEntry) {
        logger.warn("[OutboxWorker] entry not found, skipping", {
          outboxEntryId,
        })
        return
      }
      if (outboxEntry.published) {
        logger.debug("[OutboxWorker] already published, skipping", {
          outboxEntryId,
        })
        return
      }
      const storeEntry = await outboxService.retrieveEventStoreEntry(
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
      await outboxService.markPublished(outboxEntryId)
      logger.info("[OutboxWorker] entry published", {
        outbox_id: outboxEntryId,
        event_type: storeEntry.event_type,
        latency_ms:
          Date.now() - new Date(outboxEntry.created_at).getTime(),
      })
    },
  )
}

/**
 * MedusaJS scheduled job — runs every 30 seconds.
 *
 * Two responsibilities:
 *   1. Ensure the BullMQ worker for the `outbox` queue is registered
 *      (idempotent, no-ops after the first call).
 *   2. Recovery sweep: re-enqueue outbox entries that BullMQ never saw
 *      (e.g. Redis hiccup at commit time, process crash mid-enqueue).
 */
export default async function outboxWorkerJob(container: MedusaContainer) {
  const outboxService = container.resolve("eventStoreModuleService")

  try {
    ensureOutboxWorkerRegistered(container)
  } catch (error: unknown) {
    logger.error("[OutboxWorker] worker registration failed", {
      error: errorMessage(error),
    })
  }

  try {
    await processOutboxBatch(outboxService, {
      batchSize: Number(process.env.OUTBOX_BATCH_SIZE) || 50,
    })
  } catch (error: unknown) {
    logger.error("Outbox fallback poller error", { error: errorMessage(error) })
  }
}

export const config = {
  name: "outbox-worker",
  schedule: "*/30 * * * * *",
}
