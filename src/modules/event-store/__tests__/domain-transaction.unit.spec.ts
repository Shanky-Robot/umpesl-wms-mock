jest.mock("../../../lib/logger", () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}))

import { DomainTransaction } from "../../../lib/domain-transaction"
import type EventStoreModuleService from "../service"
import { logger } from "../../../lib/logger"

const mockLogger = logger as jest.Mocked<typeof logger>

const mockEventStoreService = {
  appendEvent: jest.fn(async () => ({ id: "es_01" })),
  getLatestVersion: jest.fn(async () => 0),
}

const mockEventOutboxService = {
  enqueue: jest.fn(async () => ({ id: "ob_01" })),
}

const mockManager = {}

function makeTransaction() {
  return new DomainTransaction(
    mockManager,
    mockEventStoreService as unknown as EventStoreModuleService,
    mockEventOutboxService as unknown as EventStoreModuleService,
    { user_id: "usr_test_001", ip: "127.0.0.1", user_agent: "test-agent", correlation_id: "req_test_001" },
  )
}

function validEvent(overrides: Record<string, unknown> = {}) {
  return {
    aggregateId: "550e8400-e29b-41d4-a716-446655440000",
    aggregateType: "purchase_order",
    eventType: "pom.purchase_order.created",
    payload: { id: "550e8400-e29b-41d4-a716-446655440000", status: "CREATED" },
    ...overrides,
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  mockEventStoreService.getLatestVersion.mockResolvedValue(0)
})

describe("DomainTransaction", () => {
  describe("addEvent()", () => {
    it("accepts a valid event without throwing", () => {
      expect(() => makeTransaction().addEvent(validEvent())).not.toThrow()
    })
    it("rejects an event with an invalid aggregateId (not UUID)", () => {
      expect(() => makeTransaction().addEvent(validEvent({ aggregateId: "not-a-uuid" }))).toThrow()
    })
    it("rejects an event with an empty aggregateId", () => {
      expect(() => makeTransaction().addEvent(validEvent({ aggregateId: "" }))).toThrow()
    })
    it("rejects an event with an invalid aggregateType (uppercase)", () => {
      expect(() => makeTransaction().addEvent(validEvent({ aggregateType: "PurchaseOrder" }))).toThrow()
    })
    it("rejects an event with an aggregateType exceeding 50 characters", () => {
      expect(() => makeTransaction().addEvent(validEvent({ aggregateType: "a".repeat(51) }))).toThrow()
    })
    it("rejects an event with an empty aggregateType", () => {
      expect(() => makeTransaction().addEvent(validEvent({ aggregateType: "" }))).toThrow()
    })
    it("rejects an event with an invalid eventType (missing segments)", () => {
      expect(() => makeTransaction().addEvent(validEvent({ eventType: "purchase_order.created" }))).toThrow()
    })
    it("rejects an event with an invalid eventType (uppercase)", () => {
      expect(() => makeTransaction().addEvent(validEvent({ eventType: "POM.PurchaseOrder.Created" }))).toThrow()
    })
    it("rejects an event with an empty eventType", () => {
      expect(() => makeTransaction().addEvent(validEvent({ eventType: "" }))).toThrow()
    })
    it("accepts valid snake_case aggregateType with numbers", () => {
      expect(() => makeTransaction().addEvent(validEvent({ aggregateType: "purchase_order_v2" }))).not.toThrow()
    })
    it("accepts valid three-segment eventType with numbers", () => {
      expect(() => makeTransaction().addEvent(validEvent({ eventType: "pom.purchase_order_v2.created" }))).not.toThrow()
    })
    it("buffers events in memory without writing to services", () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent())
      tx.addEvent(validEvent({ eventType: "pom.purchase_order.submitted" }))
      expect(mockEventStoreService.appendEvent).not.toHaveBeenCalled()
      expect(mockEventOutboxService.enqueue).not.toHaveBeenCalled()
    })
  })

  describe("commitEvents()", () => {
    it("writes each event to both event store and outbox", async () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent())
      await tx.commitEvents()
      expect(mockEventStoreService.appendEvent).toHaveBeenCalledTimes(1)
      expect(mockEventOutboxService.enqueue).toHaveBeenCalledTimes(1)
    })

    it("writes multiple events to both stores", async () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent())
      tx.addEvent(validEvent({ aggregateId: "660e8400-e29b-41d4-a716-446655440001", eventType: "pom.purchase_order.submitted" }))
      await tx.commitEvents()
      expect(mockEventStoreService.appendEvent).toHaveBeenCalledTimes(2)
      expect(mockEventOutboxService.enqueue).toHaveBeenCalledTimes(2)
    })

    it("auto-increments version based on getLatestVersion result", async () => {
      mockEventStoreService.getLatestVersion.mockResolvedValue(3)
      const tx = makeTransaction()
      tx.addEvent(validEvent())
      await tx.commitEvents()
      expect(mockEventStoreService.appendEvent).toHaveBeenCalledWith(mockManager, expect.objectContaining({ version: 4 }))
    })

    it("assigns version 1 for a new aggregate (latest version = 0)", async () => {
      mockEventStoreService.getLatestVersion.mockResolvedValue(0)
      const tx = makeTransaction()
      tx.addEvent(validEvent())
      await tx.commitEvents()
      expect(mockEventStoreService.appendEvent).toHaveBeenCalledWith(mockManager, expect.objectContaining({ version: 1 }))
    })

    it("increments version sequentially for multiple events on the same aggregate", async () => {
      mockEventStoreService.getLatestVersion.mockResolvedValue(0)
      const tx = makeTransaction()
      const aggregateId = "550e8400-e29b-41d4-a716-446655440000"
      tx.addEvent(validEvent({ aggregateId, eventType: "pom.purchase_order.created" }))
      tx.addEvent(validEvent({ aggregateId, eventType: "pom.purchase_order.submitted" }))
      await tx.commitEvents()
      const calls = mockEventStoreService.appendEvent.mock.calls as unknown[][]
      expect(calls[0]![1]).toEqual(expect.objectContaining({ version: 1 }))
      expect(calls[1]![1]).toEqual(expect.objectContaining({ version: 2 }))
    })

    it("attaches metadata (user_id, ip, user_agent, correlation_id) to each event", async () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent())
      await tx.commitEvents()
      expect(mockEventStoreService.appendEvent).toHaveBeenCalledWith(mockManager, expect.objectContaining({
        metadata: { user_id: "usr_test_001", ip: "127.0.0.1", user_agent: "test-agent", correlation_id: "req_test_001" },
      }))
    })

    it("sanitizes sensitive fields from the event payload", async () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent({ payload: { id: "po_01", status: "CREATED", password: "s3cret!", api_key: "key_xxx", token: "tok_yyy" } }))
      await tx.commitEvents()
      const appendedEvent = (mockEventStoreService.appendEvent.mock.calls as unknown[][])[0]![1] as {
        event_data: Record<string, unknown>
      }
      expect(appendedEvent.event_data.password).toBe("[REDACTED]")
      expect(appendedEvent.event_data.api_key).toBe("[REDACTED]")
      expect(appendedEvent.event_data.token).toBe("[REDACTED]")
      expect(appendedEvent.event_data.id).toBe("po_01")
      expect(appendedEvent.event_data.status).toBe("CREATED")
    })

    it("rejects payloads exceeding 512KB", async () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent({ payload: { data: "x".repeat(512 * 1024 + 1) } }))
      await expect(tx.commitEvents()).rejects.toThrow()
    })

    it("accepts payloads under 512KB", async () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent({ payload: { data: "x".repeat(400 * 1024) } }))
      await expect(tx.commitEvents()).resolves.not.toThrow()
    })

    it("passes the transaction manager to appendEvent and enqueue", async () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent())
      await tx.commitEvents()
      expect(mockEventStoreService.appendEvent).toHaveBeenCalledWith(mockManager, expect.any(Object))
      expect(mockEventOutboxService.enqueue).toHaveBeenCalledWith(mockManager, expect.any(Object))
    })

    it("sends correct outbox payload shape — only event_store_entry_id", async () => {
      const tx = makeTransaction()
      tx.addEvent(validEvent())
      await tx.commitEvents()
      expect(mockEventOutboxService.enqueue).toHaveBeenCalledWith(mockManager, {
        event_store_entry_id: "es_01",
      })
    })
  })

  describe("commitEvents() with zero events", () => {
    it("does not write to event store or outbox when no events are added", async () => {
      const tx = makeTransaction()
      await tx.commitEvents()
      expect(mockEventStoreService.appendEvent).not.toHaveBeenCalled()
      expect(mockEventOutboxService.enqueue).not.toHaveBeenCalled()
    })

    it("logs a warning when commitEvents() is called with zero events", async () => {
      const tx = makeTransaction()
      await tx.commitEvents()
      expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining("No events"))
    })
  })

  describe("metadata warnings", () => {
    it("logs a warning when metadata.user_id is empty", () => {
      new DomainTransaction(mockManager, mockEventStoreService as unknown as EventStoreModuleService, mockEventOutboxService as unknown as EventStoreModuleService, {
        user_id: "", ip: "127.0.0.1", user_agent: "test-agent", correlation_id: "req_test_001",
      })
      expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining("user_id"))
    })

    it("does not warn when metadata.user_id is 'system'", () => {
      new DomainTransaction(mockManager, mockEventStoreService as unknown as EventStoreModuleService, mockEventOutboxService as unknown as EventStoreModuleService, {
        user_id: "system", ip: "", user_agent: "", correlation_id: "req_system_001",
      })
      expect(mockLogger.warn).not.toHaveBeenCalledWith(expect.stringContaining("user_id"))
    })
  })

  describe("manager property", () => {
    it("exposes the underlying transaction manager", () => {
      expect(makeTransaction().manager).toBe(mockManager)
    })
  })
})
