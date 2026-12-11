jest.mock("../../../lib/logger", () => ({
  logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}))

const mockQueueAdd = jest.fn(async () => {})
const mockQueueClose = jest.fn(async () => {})
const mockWorkerOn = jest.fn()
const mockWorkerClose = jest.fn(async () => {})

// Capture the processor function passed to the Worker constructor so tests
// can invoke it directly and verify processor routing.
/** A BullMQ worker processor as the adapter registers it. */
type WorkerProcessor = (job: { name: string; data: unknown }) => Promise<unknown>

let capturedWorkerProcessors: Map<string, WorkerProcessor> = new Map()

jest.mock("bullmq", () => {
  const MockQueue = jest.fn(function (name: string) {
    return { name, add: mockQueueAdd, close: mockQueueClose }
  })

  const MockWorker = jest.fn(function (name: string, processor: WorkerProcessor) {
    capturedWorkerProcessors.set(name, processor)
    return { on: mockWorkerOn, close: mockWorkerClose }
  })

  return { Queue: MockQueue, Worker: MockWorker }
})

import { Queue, Worker } from "bullmq"
import { BullMQAdapter } from "../bullmq-adapter"

const TEST_REDIS_URL = "redis://localhost:6379"
const MockQueue = Queue as jest.MockedClass<typeof Queue>
const MockWorker = Worker as jest.MockedClass<typeof Worker>

function makeAdapter() {
  return new BullMQAdapter({
    redisUrl: TEST_REDIS_URL,
    defaultAttempts: 5,
    concurrency: 3,
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  capturedWorkerProcessors = new Map()
})

describe("BullMQAdapter", () => {
  describe("enqueue()", () => {
    it("creates a Queue on first enqueue and calls add with job name and data", async () => {
      const adapter = makeAdapter()
      await adapter.enqueue("my-queue", "my-job", { foo: "bar" })
      expect(MockQueue).toHaveBeenCalledWith("my-queue", expect.any(Object))
      expect(mockQueueAdd).toHaveBeenCalledWith("my-job", { foo: "bar" }, expect.any(Object))
    })

    it("reuses the same Queue instance for subsequent enqueues on the same queue", async () => {
      const adapter = makeAdapter()
      await adapter.enqueue("my-queue", "job-a", {})
      await adapter.enqueue("my-queue", "job-b", {})
      expect(MockQueue).toHaveBeenCalledTimes(1)
    })

    it("creates separate Queue instances for different queue names", async () => {
      const adapter = makeAdapter()
      await adapter.enqueue("queue-a", "job", {})
      await adapter.enqueue("queue-b", "job", {})
      expect(MockQueue).toHaveBeenCalledTimes(2)
    })

    it("passes jobId as deduplication key when provided", async () => {
      const adapter = makeAdapter()
      await adapter.enqueue("my-queue", "my-job", {}, { jobId: "dedup-key" })
      expect(mockQueueAdd).toHaveBeenCalledWith(
        "my-job",
        {},
        expect.objectContaining({ jobId: "dedup-key" }),
      )
    })

    it("passes attempts override when provided", async () => {
      const adapter = makeAdapter()
      await adapter.enqueue("my-queue", "my-job", {}, { attempts: 3 })
      expect(mockQueueAdd).toHaveBeenCalledWith(
        "my-job",
        {},
        expect.objectContaining({ attempts: 3 }),
      )
    })

    it("does not pass attempts when not specified (falls back to Queue default)", async () => {
      const adapter = makeAdapter()
      await adapter.enqueue("my-queue", "my-job", {})
      const callArgs = (mockQueueAdd.mock.calls as unknown[][])[0]![2] as {
        attempts?: number
      }
      expect(callArgs.attempts).toBeUndefined()
    })
  })

  describe("registerProcessor()", () => {
    it("creates a Worker for the queue on first registration", () => {
      const adapter = makeAdapter()
      adapter.registerProcessor("my-queue", "my-job", async () => {})
      expect(MockWorker).toHaveBeenCalledWith("my-queue", expect.any(Function), expect.any(Object))
    })

    it("reuses the same Worker for multiple processors on the same queue", () => {
      const adapter = makeAdapter()
      adapter.registerProcessor("my-queue", "job-a", async () => {})
      adapter.registerProcessor("my-queue", "job-b", async () => {})
      expect(MockWorker).toHaveBeenCalledTimes(1)
    })

    it("creates separate Workers for different queues", () => {
      const adapter = makeAdapter()
      adapter.registerProcessor("queue-a", "job", async () => {})
      adapter.registerProcessor("queue-b", "job", async () => {})
      expect(MockWorker).toHaveBeenCalledTimes(2)
    })

    it("routes the job to the correct processor by job name", async () => {
      const adapter = makeAdapter()
      const processorA = jest.fn(async () => {})
      const processorB = jest.fn(async () => {})
      adapter.registerProcessor("my-queue", "job-a", processorA)
      adapter.registerProcessor("my-queue", "job-b", processorB)

      const workerProcessor = capturedWorkerProcessors.get("my-queue")!
      await workerProcessor({ name: "job-a", data: { x: 1 } })
      await workerProcessor({ name: "job-b", data: { y: 2 } })

      expect(processorA).toHaveBeenCalledWith({ x: 1 })
      expect(processorB).toHaveBeenCalledWith({ y: 2 })
    })

    it("throws when a job arrives with no registered processor", async () => {
      const adapter = makeAdapter()
      adapter.registerProcessor("my-queue", "known-job", async () => {})

      const workerProcessor = capturedWorkerProcessors.get("my-queue")!
      await expect(workerProcessor({ name: "unknown-job", data: {} }))
        .rejects.toThrow("No processor registered")
    })

    it("passes concurrency config to Worker", () => {
      const adapter = makeAdapter()
      adapter.registerProcessor("my-queue", "my-job", async () => {})
      expect(MockWorker).toHaveBeenCalledWith(
        "my-queue",
        expect.any(Function),
        expect.objectContaining({ concurrency: 3 }),
      )
    })
  })

  describe("close()", () => {
    it("closes all Workers and Queues", async () => {
      const adapter = makeAdapter()
      await adapter.enqueue("queue-a", "job", {})
      await adapter.enqueue("queue-b", "job", {})
      adapter.registerProcessor("queue-a", "job", async () => {})
      adapter.registerProcessor("queue-b", "job", async () => {})

      await adapter.close()

      expect(mockWorkerClose).toHaveBeenCalledTimes(2)
      expect(mockQueueClose).toHaveBeenCalledTimes(2)
    })

    it("resolves cleanly when no queues or workers exist", async () => {
      const adapter = makeAdapter()
      await expect(adapter.close()).resolves.not.toThrow()
    })
  })
})
