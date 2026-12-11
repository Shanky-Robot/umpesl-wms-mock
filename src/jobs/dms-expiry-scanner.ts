/**
 * DMS Expiry Scanner — F3.1 §6.3
 *
 * Scheduled background job that finds documents where:
 *   expiry_date < NOW() AND is_latest = true AND is_deleted = false
 *
 * For each expired document it emits a `dms.document.expired` event.
 * Deduplication is done via a Redis TTL key so that the same document is not
 * notified more than once per DMS_EXPIRY_NOTIFICATION_TTL_HOURS window.
 *
 * Schedule: cron expression from DMS_EXPIRY_SCAN_CRON env var (default: 0 8 * * *)
 *
 * To hook into MedusaJS scheduled jobs, export a config object with `schedule`.
 * The job factory is exported separately so it can be unit-tested without a
 * real MedusaJS container.
 */

import { MedusaContainer } from "@medusajs/framework"
import {
  DOCUMENT_VAULT_MODULE as DMS_MODULE,
  DOCUMENT_VAULT_EVENTS as DMS_EVENTS,
} from "@cortex/document-vault"
import { Modules } from "@medusajs/framework/utils"
import { logger } from "../lib/logger"
import type { IEventBusModuleService } from "@medusajs/framework/types"
import type { DocumentVaultModuleService } from "@cortex/document-vault"

const EXPIRY_SCAN_CRON = process.env.DMS_EXPIRY_SCAN_CRON || "0 8 * * *"
const NOTIFICATION_TTL_HOURS =
  Number(process.env.DMS_EXPIRY_NOTIFICATION_TTL_HOURS) || 24
const REDIS_KEY_PREFIX = "dms:expiry:notified:"

/**
 * Factory function — returns the scanner function bound to the provided
 * service dependencies. Exported separately for unit testing.
 */
/** The document fields the expiry scan reads. */
interface ExpiringDocument {
  id: string
  display_name: string | null
  document_type_id: string | null
  expiry_date: Date | string | null
  created_by: string
}

export function makeScanner(deps: {
  dmsService: {
    getExpiredCurrentDocuments: () => Promise<ExpiringDocument[]>
  }
  eventBus: {
    emit: (event: { name: string; data: Record<string, unknown> }) => Promise<void>
  }
  redisClient?: {
    get: (key: string) => Promise<string | null>
    set: (key: string, value: string, exOption: "EX", ttlSeconds: number) => Promise<void>
  }
}) {
  return async function runExpiryScanner(): Promise<void> {
    const start = Date.now()

    let expiredDocs: ExpiringDocument[]

    try {
      expiredDocs = await deps.dmsService.getExpiredCurrentDocuments()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error("[DMS] Expiry scanner failed to fetch expired documents", { error: msg })
      return
    }

    logger.info("[DMS] Expiry scan run", {
      countExpired: expiredDocs.length,
      scanDurationMs: Date.now() - start,
    })

    const ttlSeconds = NOTIFICATION_TTL_HOURS * 3600

    for (const doc of expiredDocs) {
      // Deduplication check via Redis
      if (deps.redisClient) {
        try {
          const key = `${REDIS_KEY_PREFIX}${doc.id}`
          const alreadyNotified = await deps.redisClient.get(key)
          if (alreadyNotified) {
            logger.debug("[DMS] Expiry notification skipped (already notified)", { documentId: doc.id })
            continue
          }
          // Mark as notified before emitting to avoid double-fire on retry
          await deps.redisClient.set(key, "1", "EX", ttlSeconds)
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err)
          logger.warn("[DMS] Redis deduplication check failed, proceeding anyway", { documentId: doc.id, error: msg })
        }
      }

      try {
        await deps.eventBus.emit({
          name: DMS_EVENTS.DOCUMENT_EXPIRED,
          data: {
            id: doc.id,
            display_name: doc.display_name,
            document_type_id: doc.document_type_id,
            expiry_date: doc.expiry_date,
            created_by: doc.created_by,
          },
        })
        logger.info("[DMS] Expiry notification sent", { documentId: doc.id, ownerId: doc.created_by })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.error("[DMS] Failed to emit expiry event", { documentId: doc.id, error: msg })
      }
    }
  }
}

/**
 * MedusaJS scheduled job export.
 * The container is injected by the framework on each invocation.
 */
export default async function dmsExpiryScanner(container: MedusaContainer): Promise<void> {
  const dmsService = container.resolve<DocumentVaultModuleService>(DMS_MODULE)
  const eventBus = container.resolve<IEventBusModuleService>(Modules.EVENT_BUS)

  // Attempt to resolve Redis for deduplication (optional — gracefully degraded if absent)
  let redisClient: Parameters<typeof makeScanner>[0]["redisClient"]
  try {
    const redis = container.resolve<unknown>("redis")
    if (
      redis &&
      typeof (redis as { get?: unknown }).get === "function"
    ) {
      redisClient = redis as NonNullable<typeof redisClient>
    }
  } catch {
    logger.warn("[DMS] Redis not available — expiry deduplication disabled")
  }

  const scanner = makeScanner({ dmsService, eventBus, redisClient })
  await scanner()
}

export const config = {
  name: "dms-expiry-scanner",
  schedule: EXPIRY_SCAN_CRON,
}
