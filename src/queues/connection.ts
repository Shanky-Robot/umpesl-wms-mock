import IORedis from "ioredis"

let connection: IORedis | null = null

/**
 * Get a shared IORedis connection for BullMQ queues and workers.
 * Reads from REDIS_URL or falls back to REDIS_HOST/REDIS_PORT/REDIS_DB.
 */
export function getQueueConnection(): IORedis {
  if (connection) return connection

  const redisUrl = process.env.REDIS_URL
  if (redisUrl) {
    connection = new IORedis(redisUrl, { maxRetriesPerRequest: null })
  } else {
    connection = new IORedis({
      host: process.env.REDIS_HOST || "localhost",
      port: Number(process.env.REDIS_PORT) || 6379,
      db: Number(process.env.REDIS_DB) || 0,
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: null,
    })
  }

  return connection
}
