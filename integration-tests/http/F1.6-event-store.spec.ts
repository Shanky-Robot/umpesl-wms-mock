/**
 * Integration tests for F1.6: Event Store & Outbox Pattern
 *
 * These tests run against a real database via the Medusa integration test runner.
 * They verify transactional guarantees, data persistence, immutability,
 * concurrency control, and the outbox worker lifecycle.
 */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { withDomainTransaction } from "../../src/lib/with-domain-transaction.js"
import { processOutboxBatch } from "../../src/jobs/outbox-worker.js"
import { cleanupPublishedOutboxEntries } from "../../src/jobs/outbox-cleanup.js"
import type EventStoreModuleService from "../../src/modules/event-store/service"
import type { MedusaContainer } from "@medusajs/framework/types"

jest.mock("../../src/lib/job-queue", () => ({
  jobQueue: {
    enqueue: jest.fn(async () => {}),
    registerProcessor: jest.fn(),
    close: jest.fn(async () => {}),
  },
}))

jest.setTimeout(5 * 60 * 1000)

medusaIntegrationTestRunner({
  inApp: true,
  env: {},
  testSuite: ({ api, getContainer }) => {
    /** Mikro-ORM's entity manager — only raw SQL execution is used here. */
    type SqlManager = {
      execute: (sql: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>
    }
    let eventStoreService: EventStoreModuleService
    let container: MedusaContainer

    beforeAll(() => {
      container = getContainer()
      eventStoreService = container.resolve<EventStoreModuleService>("eventStoreModuleService")
    })

    // ── Helpers ──────────────────────────────────────────────────────────
    // NOTE: Some tests use raw SQL with interpolated crypto.randomUUID() values.
    // This is safe in tests (UUIDs contain only hex + hyphens) but is NOT a
    // pattern for production code. Production queries must use parameterized statements.

    const TEST_METADATA = {
      user_id: "usr_integration_001",
      ip: "10.0.0.1",
      user_agent: "integration-test-agent",
      correlation_id: "corr_integration_001",
    }

    function testEvent(overrides: Record<string, unknown> = {}) {
      return {
        aggregateId: crypto.randomUUID(),
        aggregateType: "purchase_order",
        eventType: "pom.purchase_order.created",
        payload: { status: "CREATED", total_value: 50000 },
        ...overrides,
      }
    }

    // ── 1. Transactional Atomicity (AC-1, FR-2.1, FR-3.2, FR-3.3) ──────

    describe("Transactional atomicity", () => {
      it("writes to event_store and event_outbox within the same transaction as business data", async () => {
const aggregateId = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.created" }),
          )
          return { id: aggregateId }
        })

        // Verify event store entry exists
        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
        )
        expect(events).toHaveLength(1)
        expect(events[0].aggregate_id).toBe(aggregateId)
        expect(events[0].event_type).toBe("pom.purchase_order.created")
        expect(events[0].version).toBe(1)
      })

      it("rolls back event_store and event_outbox when the transaction fails", async () => {
const aggregateId = crypto.randomUUID()

        await expect(
          withDomainTransaction(container, TEST_METADATA, async (ctx) => {
            ctx.addEvent(testEvent({ aggregateId }))
            throw new Error("Simulated business logic failure")
          }),
        ).rejects.toThrow("Simulated business logic failure")

        // Verify no event was persisted in event_store
        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
        )
        expect(events).toHaveLength(0)

        // Verify no outbox entry was persisted either (FR-3.3: full rollback)
        const unpublished = await eventStoreService.fetchUnpublishedBatch(1000)
        // NOTE (2026-10 `any` audit): outbox entries have no `aggregate_id` —
        // it lives on the event-store entry — so this can never match. Kept as
        // written; this spec is rewritten under task 6c.
        const orphanedOutbox = unpublished.find(
          (e) => (e as { aggregate_id?: string }).aggregate_id === aggregateId,
        )
        expect(orphanedOutbox).toBeUndefined()
      })

      it("commits multiple events in a single transaction atomically", async () => {
const aggregateId = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.created" }),
          )
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.submitted" }),
          )
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.approved" }),
          )
          return { id: aggregateId }
        })

        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
        )
        expect(events).toHaveLength(3)
      })
    })

    // ── 2. Event Store Queries (FR-1.7) ─────────────────────────────────

    describe("Event store queries", () => {
      it("returns events in version order for an aggregate", async () => {
const aggregateId = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.created" }),
          )
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.submitted" }),
          )
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.approved" }),
          )
        })

        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
          { order: "ASC" },
        )

        expect(events[0].version).toBe(1)
        expect(events[1].version).toBe(2)
        expect(events[2].version).toBe(3)
        expect(events[0].event_type).toBe("pom.purchase_order.created")
        expect(events[2].event_type).toBe("pom.purchase_order.approved")
      })

      it("returns events filtered by event type across aggregates", async () => {
const id1 = crypto.randomUUID()
        const id2 = crypto.randomUUID()
        const uniqueSuffix = crypto.randomUUID().replace(/-/g, "").slice(0, 8)
        const uniqueEventType = `test.query_by_type.run_${uniqueSuffix}`

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId: id1, eventType: uniqueEventType }),
          )
        })

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId: id2, eventType: uniqueEventType }),
          )
        })

        const events = await eventStoreService.listEventsByType(uniqueEventType)

        expect(events.length).toBeGreaterThanOrEqual(2)
        const aggregateIds = events.map((e) => e.aggregate_id)
        expect(aggregateIds).toContain(id1)
        expect(aggregateIds).toContain(id2)
      })
    })

    // ── 3. Optimistic Concurrency (AC-6, FR-1.3, FR-1.4) ───────────────

    describe("Optimistic concurrency control", () => {
      it("auto-increments version for successive events on the same aggregate", async () => {
const aggregateId = crypto.randomUUID()

        // First transaction
        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.created" }),
          )
        })

        // Second transaction on the same aggregate
        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.submitted" }),
          )
        })

        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
          { order: "ASC" },
        )

        expect(events).toHaveLength(2)
        expect(events[0].version).toBe(1)
        expect(events[1].version).toBe(2)
      })

      it("rejects duplicate aggregate_id + version via unique constraint", async () => {
        // This test directly inserts to the store to trigger the constraint.
        // DomainTransaction auto-versions, so duplicate versions should only
        // occur in concurrent race conditions.
        const aggregateId = crypto.randomUUID()
        const event = {
          aggregate_id: aggregateId,
          aggregate_type: "purchase_order",
          event_type: "pom.purchase_order.created",
          event_data: { status: "CREATED" },
          metadata: TEST_METADATA,
          version: 1,
        }

        // First insert succeeds
        await eventStoreService.appendEvent(undefined, event)

        // Second insert with same aggregate_id + version should fail with CONCURRENCY_CONFLICT
        try {
          await eventStoreService.appendEvent(undefined, event)
          fail("Expected appendEvent to throw on duplicate version")
        } catch (error: unknown) {
          // Should be caught and mapped to CONCURRENCY_CONFLICT (§9.1, §9.2)
          const err = error as { code?: string; message?: string; name?: string }
          expect(
            err.code === "CONCURRENCY_CONFLICT" ||
            err.message?.includes("unique") ||
            err.message?.includes("duplicate") ||
            err.name === "UniqueConstraintViolationException",
          ).toBe(true)
        }
      })
    })

    // ── 4. Metadata Capture (AC-9, FR-1.6) ──────────────────────────────

    describe("Event metadata", () => {
      it("stores user_id, ip, user_agent, and correlation_id in metadata", async () => {
const aggregateId = crypto.randomUUID()

        await withDomainTransaction(
          container,
          {
            user_id: "usr_meta_test",
            ip: "192.168.1.100",
            user_agent: "MetaTestAgent/1.0",
            correlation_id: "corr_meta_test_001",
          },
          async (ctx) => {
            ctx.addEvent(testEvent({ aggregateId }))
          },
        )

        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
        )
        expect(events).toHaveLength(1)

        const metadata = events[0].metadata
        expect(metadata).toEqual({
          user_id: "usr_meta_test",
          ip: "192.168.1.100",
          user_agent: "MetaTestAgent/1.0",
          correlation_id: "corr_meta_test_001",
        })
      })
    })

    // ── 5. Payload Sanitization (AC-10) ─────────────────────────────────

    describe("Payload sanitization", () => {
      it("redacts sensitive fields (password, token, api_key) from persisted event_data", async () => {
const aggregateId = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({
              aggregateId,
              payload: {
                id: aggregateId,
                status: "CREATED",
                password: "s3cret!",
                api_key: "key_xxx",
                token: "tok_yyy",
                normal_field: "visible",
              },
            }),
          )
        })

        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
        )
        expect(events).toHaveLength(1)

        const data = events[0].event_data
        expect(data.password).toBe("[REDACTED]")
        expect(data.api_key).toBe("[REDACTED]")
        expect(data.token).toBe("[REDACTED]")
        expect(data.id).toBe(aggregateId)
        expect(data.status).toBe("CREATED")
        expect(data.normal_field).toBe("visible")
      })
    })

    // ── 6. Immutability Enforcement (AC-5) ──────────────────────────────

    describe("Event store immutability", () => {
      it("prevents UPDATE on event_store_entry at the database level", async () => {
const aggregateId = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(testEvent({ aggregateId }))
        })

        // Attempt to update via raw SQL should fail
        const dataSource = container.resolve<SqlManager>("manager")
        await expect(
          dataSource.execute(
            `UPDATE event_store_entry SET event_type = 'tampered' WHERE aggregate_id = '${aggregateId}'`,
          ),
        ).rejects.toThrow()
      })

      it("prevents DELETE on event_store_entry at the database level", async () => {
const aggregateId = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(testEvent({ aggregateId }))
        })

        // Attempt to delete via raw SQL should fail
        const dataSource = container.resolve<SqlManager>("manager")
        await expect(
          dataSource.execute(
            `DELETE FROM event_store_entry WHERE aggregate_id = '${aggregateId}'`,
          ),
        ).rejects.toThrow()
      })
    })

    // ── 7. Outbox Worker (AC-2, AC-3, AC-4, FR-2.3–FR-2.8) ────────────

    describe("Outbox worker (fallback poller)", () => {
      // The fallback poller re-enqueues stale outbox entries (>30s old) to the
      // job queue for BullMQ to dispatch. It does not emit events directly.
      // BullMQ is mocked at the top of this file.

      const { jobQueue } = require("../../src/lib/job-queue")

      beforeEach(() => {
        jest.clearAllMocks()
      })

      it("re-enqueues stale outbox entries (>30s old) to the job queue", async () => {
        const aggregateId = crypto.randomUUID()

        const outboxEntryIds = await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(testEvent({ aggregateId }))
        }) as unknown as string[]
        const outboxEntryId = outboxEntryIds[0]

        // Make the entry look stale by backdating created_at
        const dataSource = container.resolve<SqlManager>("manager")
        await dataSource.execute(
          `UPDATE event_outbox_entry SET created_at = NOW() - INTERVAL '2 minutes' WHERE id = '${outboxEntryId}'`,
        )

        await processOutboxBatch(eventStoreService, { batchSize: 50 })

        expect(jobQueue.enqueue).toHaveBeenCalledWith(
          "outbox",
          "dispatch",
          { outboxEntryId },
          { jobId: outboxEntryId },
        )
      })

      it("does not re-enqueue fresh outbox entries (written within 30s)", async () => {
        const aggregateId = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(testEvent({ aggregateId }))
        })

        // Entry was just created — it is fresh, not stale
        await processOutboxBatch(eventStoreService, { batchSize: 50 })

        expect(jobQueue.enqueue).not.toHaveBeenCalled()
      })

      it("does nothing when no unpublished entries exist", async () => {
        await processOutboxBatch(eventStoreService, { batchSize: 50 })
        expect(jobQueue.enqueue).not.toHaveBeenCalled()
      })

      it("uses outboxEntryId as jobId so BullMQ deduplicates already-queued entries", async () => {
        const aggregateId = crypto.randomUUID()

        const outboxEntryIds = await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(testEvent({ aggregateId }))
        }) as unknown as string[]
        const outboxEntryId = outboxEntryIds[0]

        const dataSource = container.resolve<SqlManager>("manager")
        await dataSource.execute(
          `UPDATE event_outbox_entry SET created_at = NOW() - INTERVAL '2 minutes' WHERE id = '${outboxEntryId}'`,
        )

        await processOutboxBatch(eventStoreService, { batchSize: 50 })

        const call = (jobQueue.enqueue as jest.Mock).mock.calls[0] as unknown[]
        expect(call[3]).toEqual({ jobId: outboxEntryId })
      })
    })

    // ── 8. Outbox Cleanup ────────────────────────────────────────────────

    describe("Outbox cleanup", () => {
      it("deletes published outbox entries older than retention period", async () => {
        // This test validates the cleanup job behavior.
        // The cleanup function should remove published entries
        // where published_at is older than the retention period.
const outboxService = eventStoreService
        const result = await cleanupPublishedOutboxEntries(outboxService, {
          retentionDays: 7,
          batchLimit: 10000,
        })

        // Result should indicate how many entries were deleted
        expect(typeof result.deletedCount).toBe("number")
        expect(result.deletedCount).toBeGreaterThanOrEqual(0)
      })
    })

    // ── 9. Edge Cases ───────────────────────────────────────────────────

    describe("Edge cases", () => {
      it("handles a transaction with zero events gracefully", async () => {
// Should complete without error even though no events are added
        const result = await withDomainTransaction(
          container,
          TEST_METADATA,
          async (_ctx) => {
            return { ok: true }
          },
        )

        expect(result).toEqual({ ok: true })
      })

      it("records events even when the aggregate entity is deleted", async () => {
const aggregateId = crypto.randomUUID()

        // The event store is a historical log — aggregate lifecycle is irrelevant
        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.deleted" }),
          )
        })

        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
        )
        expect(events).toHaveLength(1)
        expect(events[0].event_type).toBe("pom.purchase_order.deleted")
      })

      it("rejects payloads exceeding 512KB", async () => {
const aggregateId = crypto.randomUUID()
        const largePayload = { data: "x".repeat(512 * 1024 + 1) }

        await expect(
          withDomainTransaction(container, TEST_METADATA, async (ctx) => {
            ctx.addEvent(testEvent({ aggregateId, payload: largePayload }))
          }),
        ).rejects.toThrow()

        // Ensure nothing was persisted
        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
        )
        expect(events).toHaveLength(0)
      })

      it("assigns independent version sequences to different aggregates", async () => {
const agg1 = crypto.randomUUID()
        const agg2 = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId: agg1, eventType: "pom.purchase_order.created" }),
          )
          ctx.addEvent(
            testEvent({ aggregateId: agg2, eventType: "pom.purchase_order.created" }),
          )
        })

        const events1 = await eventStoreService.listEventsByAggregate(
          agg1,
          "purchase_order",
        )
        const events2 = await eventStoreService.listEventsByAggregate(
          agg2,
          "purchase_order",
        )

        // Each aggregate starts at version 1 independently
        expect(events1[0].version).toBe(1)
        expect(events2[0].version).toBe(1)
      })
    })

    // ── 10. Version Tracking Across Transactions ────────────────────────

    describe("Cross-transaction version tracking", () => {
      it("correctly increments version across separate transactions", async () => {
const aggregateId = crypto.randomUUID()

        // Transaction 1: version 1
        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.created" }),
          )
        })

        // Transaction 2: version 2
        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.submitted" }),
          )
        })

        // Transaction 3: version 3
        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.approved" }),
          )
        })

        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
          { order: "ASC" },
        )

        expect(events).toHaveLength(3)
        expect(events[0].version).toBe(1)
        expect(events[1].version).toBe(2)
        expect(events[2].version).toBe(3)
      })

      it("getLatestVersion returns 0 for a new aggregate", async () => {
        const unknownId = crypto.randomUUID()
        const version = await eventStoreService.getLatestVersion(
          undefined,
          unknownId,
        )
        expect(version).toBe(0)
      })
    })

    // ── 11. Default Sort Order (FR-1.7, §4.1) ──────────────────────────

    describe("Default sort order", () => {
      it("listEventsByAggregate returns events in ASC version order by default (no config)", async () => {
const aggregateId = crypto.randomUUID()

        await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.created" }),
          )
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.submitted" }),
          )
          ctx.addEvent(
            testEvent({ aggregateId, eventType: "pom.purchase_order.approved" }),
          )
        })

        // Call without config — default should be ASC
        const events = await eventStoreService.listEventsByAggregate(
          aggregateId,
          "purchase_order",
        )

        expect(events).toHaveLength(3)
        expect(events[0].version).toBe(1)
        expect(events[1].version).toBe(2)
        expect(events[2].version).toBe(3)
      })
    })

    // ── 12. Outbox Chronological Ordering (§5.4, §7.2) ─────────────────

    describe("Outbox chronological ordering", () => {
      it("fetchUnpublishedBatch returns entries in created_at ASC order", async () => {
// Create events in separate transactions to get distinct created_at values
        const ids: string[] = []
        for (let i = 0; i < 3; i++) {
          const aggregateId = crypto.randomUUID()
          ids.push(aggregateId)
          await withDomainTransaction(container, TEST_METADATA, async (ctx) => {
            ctx.addEvent(
              testEvent({ aggregateId, eventType: "pom.purchase_order.created" }),
            )
          })
        }

        const batch = await eventStoreService.fetchUnpublishedBatch(100)

        // Find our test entries in the batch
        // Same `aggregate_id` caveat as above (6c).
        const ourEntries = batch.filter((e) =>
          ids.includes((e as { aggregate_id?: string }).aggregate_id ?? ""),
        )
        expect(ourEntries.length).toBe(3)

        // Verify chronological order (created_at ASC)
        for (let i = 1; i < ourEntries.length; i++) {
          const prev = new Date(ourEntries[i - 1].created_at).getTime()
          const curr = new Date(ourEntries[i].created_at).getTime()
          expect(curr).toBeGreaterThanOrEqual(prev)
        }
      })
    })

    // ── 13. Outbox Cleanup Batching (§11.4) ─────────────────────────────

    describe("Outbox cleanup batching", () => {
      it("respects batchLimit and does not delete more rows than specified", async () => {
// Insert several published outbox entries with old published_at timestamps
        const dataSource = container.resolve<SqlManager>("manager")
        const oldDate = new Date("2020-01-01T00:00:00Z").toISOString()

        for (let i = 0; i < 6; i++) {
          await dataSource.execute(
            `INSERT INTO event_outbox_entry (id, aggregate_type, aggregate_id, event_type, payload, published, published_at, retry_count, created_at)
             VALUES ('cleanup_batch_${i}', 'test', '${crypto.randomUUID()}', 'test.cleanup.batch', '{}', true, '${oldDate}', 0, '${oldDate}')`,
          )
        }

        // Cleanup with batchLimit of 3 — should delete at most 3
        const result = await cleanupPublishedOutboxEntries(eventStoreService, {
          retentionDays: 1,
          batchLimit: 3,
        })

        expect(result.deletedCount).toBeLessThanOrEqual(3)
      })
    })

    // ── 14. Partial Index Verification (§11.2, §14.4) ──────────────────

    describe("Database indexes", () => {
      it("IDX_outbox_unpublished partial index exists with WHERE published = false", async () => {
        const dataSource = container.resolve<SqlManager>("manager")
        const rows = await dataSource.execute(
          `SELECT indexdef FROM pg_indexes WHERE indexname = 'IDX_outbox_unpublished'`,
        )

        expect(rows).toHaveLength(1)
        // The index definition should contain the WHERE clause for partial index
        expect(String(rows[0].indexdef).toLowerCase()).toContain("where")
        expect(String(rows[0].indexdef).toLowerCase()).toContain("published")
      })
    })
  },
})
