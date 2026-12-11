import { logger } from "../lib/logger"
import type { OutboxCleanupConfig } from "../modules/event-store/types"
import { errorMessage } from "../lib/errors"
import type EventStoreModuleService from "../modules/event-store/service"
import type { MedusaContainer } from "@medusajs/framework/types"

/**
 * Delete published outbox entries older than the retention period.
 * Exported for unit/integration testing.
 */
export async function cleanupPublishedOutboxEntries(
  outboxService: EventStoreModuleService,
  config: OutboxCleanupConfig,
): Promise<{ deletedCount: number }> {
  const deletedCount = await outboxService.cleanupPublishedEntries(
    config.retentionDays,
    config.batchLimit,
  )

  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - config.retentionDays)

  logger.info("Outbox cleanup completed", {
    deleted_count: deletedCount,
    cutoff_date: cutoffDate.toISOString(),
  })

  return { deletedCount }
}

/**
 * MedusaJS scheduled job — runs daily at 02:00 UTC.
 */
export default async function outboxCleanupJob(container: MedusaContainer) {
  const outboxService = container.resolve("eventStoreModuleService")

  try {
    await cleanupPublishedOutboxEntries(outboxService, {
      retentionDays: Number(process.env.OUTBOX_CLEANUP_RETENTION_DAYS) || 7,
      batchLimit: 10000,
    })
  } catch (error: unknown) {
    logger.error("Outbox cleanup error", { error: errorMessage(error) })
  }
}

export const config = {
  name: "outbox-cleanup",
  schedule: "0 2 * * *",
}
