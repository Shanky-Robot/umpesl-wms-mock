import { BullMQAdapter } from "./bullmq-adapter"
import type { IJobQueue } from "./types"
import { env } from "../env"
import { logger } from "../logger"

/**
 * Application-wide job queue instance.
 *
 * All Medusa code (subscribers, withDomainTransaction, scheduled jobs) imports
 * from this path. Nothing outside this directory imports from BullMQ directly.
 * To replace BullMQ: implement IJobQueue in a new adapter, swap the
 * instantiation below, and no other file needs to change.
 */
export const jobQueue: IJobQueue = new BullMQAdapter({
  redisUrl: env.REDIS_URL,
  defaultAttempts: env.OUTBOX_MAX_RETRIES,
  concurrency: env.OUTBOX_BULL_CONCURRENCY,
})

const shutdown = async () => {
  logger.info("[JobQueue] Shutdown signal received — draining workers...")
  await jobQueue.close()
}
process.once("SIGTERM", shutdown)
process.once("SIGINT", shutdown)

export type { IJobQueue, JobOptions, JobProcessor } from "./types"
