import { MedusaService } from "@medusajs/framework/utils";
import { EventStoreEntry, EventOutboxEntry } from "./models";
import type { AppendEventInput, EnqueueOutboxInput } from "./types";
import { errorMessage, errorProperty } from "../../lib/errors"

class EventStoreModuleService extends MedusaService({
  EventStoreEntry,
  EventOutboxEntry,
}) {
  /**
   * Append an event to the event store within an existing transaction.
   */
  async appendEvent(_transactionManager: unknown, event: AppendEventInput) {
    try {
      console.log("- >>>> appendEvent");
      const entry = await this.createEventStoreEntries({
        aggregate_id: event.aggregate_id,
        aggregate_type: event.aggregate_type,
        event_type: event.event_type,
        event_data: event.event_data,
        metadata: event.metadata
          ? ({ ...event.metadata } as Record<string, unknown>)
          : null,
        version: event.version,
      });
      return entry;
    } catch (error: unknown) {
      const message = errorMessage(error);
      if (
        errorProperty(error, "name") === "UniqueConstraintViolationException" ||
        message.includes("unique") ||
        message.includes("duplicate") ||
        errorProperty(error, "code") === "23505"
      ) {
        throw Object.assign(
          new Error(
            `Concurrency conflict: aggregate ${event.aggregate_id} version ${event.version} already exists`,
          ),
          { code: "CONCURRENCY_CONFLICT", statusCode: 409 },
        );
      }
      throw error;
    }
  }

  /**
   * Query events for an aggregate.
   * Default order is ASC (oldest/lowest version first).
   */
  async listEventsByAggregate(
    aggregateId: string,
    aggregateType: string,
    config?: { order?: "ASC" | "DESC"; limit?: number },
  ) {
    const order = config?.order ?? "ASC";
    const [entries] = await this.listAndCountEventStoreEntries(
      {
        aggregate_id: aggregateId,
        aggregate_type: aggregateType,
      },
      {
        order: { version: order },
        take: config?.limit,
      },
    );
    return entries;
  }

  /**
   * Query events by type across all aggregates.
   */
  async listEventsByType(
    eventType: string,
    config?: { limit?: number; offset?: number },
  ) {
    const [entries] = await this.listAndCountEventStoreEntries(
      {
        event_type: eventType,
      },
      {
        take: config?.limit,
        skip: config?.offset,
        order: { created_at: "ASC" },
      },
    );
    return entries;
  }

  /**
   * Get the latest version number for an aggregate.
   * Returns 0 if no events exist for this aggregate.
   */
  async getLatestVersion(
    _transactionManager: unknown,
    aggregateId: string,
  ): Promise<number> {
    const [entries] = await this.listAndCountEventStoreEntries(
      {
        aggregate_id: aggregateId,
      },
      {
        order: { version: "DESC" },
        take: 1,
      },
    );

    if (entries.length === 0) return 0;
    return entries[0].version;
  }

  /**
   * Write an outbox entry within an existing transaction.
   */
  async enqueue(_transactionManager: unknown, entry: EnqueueOutboxInput) {
    const outboxEntry = await this.createEventOutboxEntries({
      event_store_entry_id: entry.event_store_entry_id,
      published: false,
      retry_count: 0,
    });
    return outboxEntry;
  }

  /**
   * Fetch a batch of unpublished entries ordered by created_at ASC.
   */
  async fetchUnpublishedBatch(batchSize: number) {
    const [entries] = await this.listAndCountEventOutboxEntries(
      {
        published: false,
      },
      {
        order: { created_at: "ASC" },
        take: batchSize,
      },
    );
    return entries;
  }

  /**
   * Mark an outbox entry as published with a timestamp.
   */
  async markPublished(id: string) {
    await this.updateEventOutboxEntries({
      id,
      published: true,
      published_at: new Date(),
    });
  }

  /**
   * Record a publish failure — increment retry_count and store the error.
   */
  async recordFailure(id: string, error: string) {
    const entry = await this.retrieveEventOutboxEntry(id);
    if (!entry) return;

    await this.updateEventOutboxEntries({
      id,
      retry_count: entry.retry_count + 1,
      last_error: error,
    });
  }

  /**
   * Get count of unpublished outbox entries for monitoring.
   */
  async getQueueDepth(): Promise<number> {
    const [, count] = await this.listAndCountEventOutboxEntries({
      published: false,
    });
    return count;
  }

  /**
   * Delete published outbox entries older than the retention period.
   * Returns the count of deleted rows.
   */
  async cleanupPublishedEntries(
    retentionDays: number,
    batchLimit: number,
  ): Promise<number> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - retentionDays);

    const [entries] = await this.listAndCountEventOutboxEntries(
      {
        published: true,
      },
      {
        order: { published_at: "ASC" },
        take: batchLimit,
      },
    );

    const toDelete = entries.filter(
      (e) => e.published_at && new Date(e.published_at) < cutoff,
    );

    if (toDelete.length === 0) return 0;

    await this.deleteEventOutboxEntries(toDelete.map((e) => e.id));
    return toDelete.length;
  }
}

export default EventStoreModuleService;
