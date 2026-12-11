jest.mock("../../../lib/logger", () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}))

jest.mock("../../../lib/job-queue", () => ({
  jobQueue: {
    enqueue: jest.fn(async () => {}),
    registerProcessor: jest.fn(),
    close: jest.fn(async () => {}),
  },
}))

import { processOutboxBatch } from "../../../jobs/outbox-worker"
import { jobQueue } from "../../../lib/job-queue"
import { OUTBOX_QUEUE, OUTBOX_JOB } from "../../../modules/event-store/types"
import { logger } from "../../../lib/logger"
import type EventStoreModuleService from "../service"

const mockLogger = logger as jest.Mocked<typeof logger>
const mockEnqueue = jobQueue.enqueue as jest.Mock

const STALE_AGE_MS = 31_000

function makeOutboxEntry(overrides: Record<string, unknown> = {}) {
  return {
    id: "ob_01",
    aggregate_type: "purchase_order",
    aggregate_id: "550e8400-e29b-41d4-a716-446655440000",
    event_type: "pom.purchase_order.created",
    payload: { id: "550e8400-e29b-41d4-a716-446655440000", status: "CREATED" },
    published: false,
    created_at: new Date(Date.now() - STALE_AGE_MS),
    ...overrides,
  }
}

/** An outbox entry as the fallback poller reads it. */
type OutboxEntry = ReturnType<typeof makeOutboxEntry>

const mockOutboxService = {
  fetchUnpublishedBatch: jest.fn(async (): Promise<OutboxEntry[]> => []),
}

beforeEach(() => {
  jest.clearAllMocks()
  mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([])
})

describe("outbox-worker (fallback poller): processOutboxBatch", () => {
  describe("batch fetching", () => {
    it("fetches unpublished entries with configured batch size", async () => {
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockOutboxService.fetchUnpublishedBatch).toHaveBeenCalledWith(50)
    })

    it("does nothing when no unpublished entries exist", async () => {
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockEnqueue).not.toHaveBeenCalled()
    })
  })

  describe("stale entry detection", () => {
    it("re-enqueues entries older than the stale threshold", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry({ id: "ob_stale" }),
      ])
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockEnqueue).toHaveBeenCalledWith(
        OUTBOX_QUEUE,
        OUTBOX_JOB,
        { outboxEntryId: "ob_stale" },
        { jobId: "ob_stale" },
      )
    })

    it("does NOT re-enqueue fresh entries (under the stale threshold)", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry({ id: "ob_fresh", created_at: new Date(Date.now() - 5_000) }),
      ])
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockEnqueue).not.toHaveBeenCalled()
    })

    it("re-enqueues only the stale entries when batch contains a mix", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry({ id: "ob_stale_1" }),
        makeOutboxEntry({ id: "ob_fresh", created_at: new Date(Date.now() - 5_000) }),
        makeOutboxEntry({ id: "ob_stale_2" }),
      ])
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockEnqueue).toHaveBeenCalledTimes(2)
      expect(mockEnqueue).toHaveBeenCalledWith(OUTBOX_QUEUE, OUTBOX_JOB, { outboxEntryId: "ob_stale_1" }, { jobId: "ob_stale_1" })
      expect(mockEnqueue).toHaveBeenCalledWith(OUTBOX_QUEUE, OUTBOX_JOB, { outboxEntryId: "ob_stale_2" }, { jobId: "ob_stale_2" })
    })

    it("re-enqueues all entries when the entire batch is stale", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry({ id: "ob_01" }),
        makeOutboxEntry({ id: "ob_02" }),
        makeOutboxEntry({ id: "ob_03" }),
      ])
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockEnqueue).toHaveBeenCalledTimes(3)
    })
  })

  describe("jobId deduplication", () => {
    it("uses outboxEntryId as jobId so the queue deduplicates already-queued entries", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry({ id: "ob_dup" }),
      ])
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockEnqueue).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        expect.any(Object),
        { jobId: "ob_dup" },
      )
    })
  })

  describe("error handling", () => {
    it("continues re-enqueuing remaining entries when one enqueue fails", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry({ id: "ob_01" }),
        makeOutboxEntry({ id: "ob_02" }),
        makeOutboxEntry({ id: "ob_03" }),
      ])
      mockEnqueue
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error("Redis unavailable"))
        .mockResolvedValueOnce(undefined)
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockEnqueue).toHaveBeenCalledTimes(3)
    })

    it("logs an error when enqueue fails for an entry", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry({ id: "ob_fail" }),
      ])
      mockEnqueue.mockRejectedValueOnce(new Error("Redis unavailable"))
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining("re-enqueue"),
        expect.objectContaining({ outbox_id: "ob_fail" }),
      )
    })
  })

  describe("observability", () => {
    it("logs a warning when stale entries are found", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry(),
      ])
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining("stale"),
        expect.objectContaining({ count: 1 }),
      )
    })

    it("does not log a warning when no stale entries exist", async () => {
      mockOutboxService.fetchUnpublishedBatch.mockResolvedValue([
        makeOutboxEntry({ created_at: new Date(Date.now() - 5_000) }),
      ])
      await processOutboxBatch(mockOutboxService as unknown as EventStoreModuleService, { batchSize: 50 })
      expect(mockLogger.warn).not.toHaveBeenCalled()
    })
  })
})
