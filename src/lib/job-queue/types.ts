export interface JobOptions {
  /** Max number of attempts including the first try. Overrides the adapter default. */
  attempts?: number
  /** Initial backoff delay in ms for exponential retry. */
  backoffDelay?: number
  /** Deduplication key — the queue will ignore a second enqueue with the same jobId. */
  jobId?: string
}

export type JobProcessor<T = unknown> = (data: T) => Promise<void>

export interface IJobQueue {
  /**
   * Enqueue a job for async processing.
   * Callers (subscribers, domain transaction) import this interface only —
   * they never import from BullMQ or any other queue library directly.
   */
  enqueue<T = unknown>(
    queue: string,
    job: string,
    data: T,
    options?: JobOptions,
  ): Promise<void>

  /**
   * Register a processor for a job type on a queue.
   * Called once at startup (inside Medusa loaders) to wire up handlers.
   * The underlying queue library handles retries, backoff, and concurrency.
   */
  registerProcessor<T = unknown>(
    queue: string,
    job: string,
    processor: JobProcessor<T>,
  ): void

  /** Graceful shutdown — drain in-flight jobs and close connections. */
  close(): Promise<void>
}
