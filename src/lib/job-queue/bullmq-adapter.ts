import { Queue, Worker } from "bullmq"
import type { RedisOptions } from "ioredis"
import type { IJobQueue, JobOptions, JobProcessor } from "./types"
import { logger } from "../logger"

export interface BullMQAdapterConfig {
  redisUrl: string
  /** Default max attempts for all jobs (can be overridden per enqueue call). */
  defaultAttempts?: number
  /** Number of jobs each Worker processes in parallel, per queue. */
  concurrency?: number
}

function parseRedisUrl(url: string): RedisOptions {
  const parsed = new URL(url)
  return {
    host: parsed.hostname,
    port: Number(parsed.port) || 6379,
    password: parsed.password || undefined,
    db: parsed.pathname ? Number(parsed.pathname.slice(1)) || 0 : 0,
    maxRetriesPerRequest: null,
  }
}

/**
 * BullMQ implementation of IJobQueue.
 *
 * Medusa code (subscribers, withDomainTransaction, jobs) depends only on
 * IJobQueue — they never import BullMQ. To swap to a different queue
 * library, implement IJobQueue in a new adapter and update index.ts.
 *
 * One Queue + one Worker is created per logical queue name, on demand.
 * Multiple job types on the same queue are routed by job name inside the
 * single Worker handler.
 */
export class BullMQAdapter implements IJobQueue {
  private readonly config: Required<BullMQAdapterConfig>
  private readonly queues = new Map<string, Queue>()
  private readonly workers = new Map<string, Worker>()
  private readonly processors = new Map<string, JobProcessor>()

  constructor(config: BullMQAdapterConfig) {
    this.config = {
      defaultAttempts: config.defaultAttempts ?? 10,
      concurrency: config.concurrency ?? 5,
      redisUrl: config.redisUrl,
    }
  }

  async enqueue<T>(
    queue: string,
    job: string,
    data: T,
    options?: JobOptions,
  ): Promise<void> {
    const q = this.getOrCreateQueue(queue)
    await q.add(job, data, {
      jobId: options?.jobId,
      ...(options?.attempts !== undefined && { attempts: options.attempts }),
      ...(options?.backoffDelay !== undefined && {
        backoff: { type: "exponential", delay: options.backoffDelay },
      }),
    })
  }

  registerProcessor<T>(
    queue: string,
    job: string,
    processor: JobProcessor<T>,
  ): void {
    const key = this.processorKey(queue, job)
    this.processors.set(key, processor as JobProcessor)

    if (!this.workers.has(queue)) {
      const worker = new Worker(
        queue,
        async (bullJob) => {
          const p = this.processors.get(this.processorKey(queue, bullJob.name))
          if (!p) {
            throw new Error(
              `[JobQueue] No processor registered for ${queue}::${bullJob.name}`,
            )
          }
          await p(bullJob.data)
        },
        {
          connection: parseRedisUrl(this.config.redisUrl),
          concurrency: this.config.concurrency,
        },
      )

      worker.on("failed", (bullJob, err) => {
        logger.error("[JobQueue] Job failed", {
          queue,
          job: bullJob?.name,
          attempt: bullJob?.attemptsMade,
          error: err.message,
        })
      })

      this.workers.set(queue, worker)
    }
  }

  async close(): Promise<void> {
    await Promise.all([...this.workers.values()].map((w) => w.close()))
    await Promise.all([...this.queues.values()].map((q) => q.close()))
    logger.info("[JobQueue] All workers and queues closed")
  }

  private getOrCreateQueue(name: string): Queue {
    if (!this.queues.has(name)) {
      this.queues.set(
        name,
        new Queue(name, {
          connection: parseRedisUrl(this.config.redisUrl),
          defaultJobOptions: {
            attempts: this.config.defaultAttempts,
            backoff: { type: "exponential", delay: 1000 },
            removeOnComplete: { count: 1000 },
            removeOnFail: { count: 5000 },
          },
        }),
      )
    }
    return this.queues.get(name)!
  }

  private processorKey(queue: string, job: string): string {
    return `${queue}::${job}`
  }
}
