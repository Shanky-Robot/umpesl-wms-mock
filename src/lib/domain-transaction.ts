import { sanitizeBody } from "./audit-sanitizer"
import { logger } from "./logger"
import type EventStoreModuleService from "../modules/event-store/service"
import {
  DomainEventSchema,
  type DomainEventInput,
  type EventMetadata,
} from "../modules/event-store/types"

const DEFAULT_MAX_PAYLOAD_KB = 512

export class DomainTransaction {
  /** Opaque transaction handle passed through to the event store (unused today). */
  readonly manager: unknown

  private events: DomainEventInput[] = []
  private eventStoreService: EventStoreModuleService
  private eventOutboxService: EventStoreModuleService
  private metadata: EventMetadata

  constructor(
    manager: unknown,
    eventStoreService: EventStoreModuleService,
    eventOutboxService: EventStoreModuleService,
    metadata: EventMetadata,
  ) {
    this.manager = manager
    this.eventStoreService = eventStoreService
    this.eventOutboxService = eventOutboxService
    this.metadata = metadata

    if (!metadata.user_id) {
      logger.warn("DomainTransaction created with empty user_id — expected for system events only")
    }
  }

  addEvent(event: DomainEventInput): void {
    DomainEventSchema.parse(event)
    this.events.push(event)
  }

  /**
   * Writes all buffered events to the event store and outbox atomically.
   * Returns the outbox entry IDs so the caller can enqueue BullMQ dispatch
   * jobs after the DB transaction commits.
   *
   * Does NOT emit to the Medusa event bus — that is the BullMQ worker's job.
   */
  async commitEvents(): Promise<string[]> {
    if (this.events.length === 0) {
      logger.warn("No events to commit in DomainTransaction")
      return []
    }

    const outboxEntryIds: string[] = []
    const versionMap = new Map<string, number>()

    for (const event of this.events) {
      const serialized = JSON.stringify(event.payload)
      const sizeBytes = Buffer.byteLength(serialized, "utf8")
      const maxBytes = DEFAULT_MAX_PAYLOAD_KB * 1024

      if (sizeBytes > maxBytes) {
        throw new Error(
          `Event payload for ${event.eventType} exceeds ${DEFAULT_MAX_PAYLOAD_KB}KB limit (${sizeBytes} bytes). ` +
          `Store large data in the source table and include a reference in the event payload instead.`,
        )
      }

      const sanitizedPayload = sanitizeBody(event.payload) as Record<string, unknown>

      let baseVersion = versionMap.get(event.aggregateId)
      if (baseVersion === undefined) {
        baseVersion = await this.eventStoreService.getLatestVersion(
          this.manager,
          event.aggregateId,
        ) as number
      }
      const nextVersion = (baseVersion ?? 0) + 1
      versionMap.set(event.aggregateId, nextVersion)

      const storeEntry = await this.eventStoreService.appendEvent(this.manager, {
        aggregate_id: event.aggregateId,
        aggregate_type: event.aggregateType,
        event_type: event.eventType,
        event_data: sanitizedPayload,
        metadata: this.metadata,
        version: nextVersion,
      })

      const outboxEntry = await this.eventOutboxService.enqueue(this.manager, {
        event_store_entry_id: storeEntry.id,
      })

      outboxEntryIds.push(outboxEntry.id)

      logger.debug("Event committed to store", {
        aggregate_id: event.aggregateId,
        aggregate_type: event.aggregateType,
        event_type: event.eventType,
        version: nextVersion,
        outbox_id: outboxEntry.id,
        correlation_id: this.metadata.correlation_id,
      })
    }

    return outboxEntryIds
  }
}
