import { z } from "zod"

// Accept both UUID v4 and ULID (MedusaJS uses ULIDs for entity IDs)
const uuidOrUlid = z
  .string()
  .min(1, "aggregateId is required")
  .refine(
    (val) =>
      // UUID v4
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val) ||
      // ULID (26 chars, Crockford Base32)
      /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(val),
    { message: "aggregateId must be a valid UUID or ULID" },
  )

export const DomainEventSchema = z.object({
  aggregateId: uuidOrUlid,
  aggregateType: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z][a-z0-9_]*$/, "aggregateType must be lowercase snake_case"),
  eventType: z
    .string()
    .min(1)
    .max(100)
    .regex(
      /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/,
      "eventType must follow <module>.<entity>.<action> format",
    ),
  payload: z.record(z.unknown()),
})

export type DomainEventInput = z.infer<typeof DomainEventSchema>

export interface EventMetadata {
  user_id: string
  ip: string
  user_agent: string
  correlation_id: string
}

export interface AppendEventInput {
  aggregate_id: string
  aggregate_type: string
  event_type: string
  event_data: Record<string, unknown>
  metadata?: EventMetadata | null
  version: number
}

export interface EnqueueOutboxInput {
  event_store_entry_id: string
}

export interface OutboxWorkerConfig {
  batchSize: number
}

export const OUTBOX_QUEUE = "outbox"
export const OUTBOX_JOB = "dispatch"

export interface OutboxJobData {
  outboxEntryId: string
}

export interface OutboxCleanupConfig {
  retentionDays: number
  batchLimit: number
}
