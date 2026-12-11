/**
 * The POM subscriber must register the queue's processors before enqueuing.
 *
 * Medusa v2 never runs `src/loaders/pom-events-worker.ts`, so until this fix
 * nothing consumed the `pom-events` queue: every PO event was enqueued and
 * left in Redis (25 found on cortex-dev, 2026-10-13).
 */
const mockRegisterProcessor = jest.fn()
const mockEnqueue = jest.fn(async () => undefined)

jest.mock("../../lib/job-queue", () => ({
  jobQueue: {
    registerProcessor: (...a: unknown[]) => mockRegisterProcessor(...a),
    enqueue: (...a: unknown[]) => mockEnqueue(...(a as [])),
  },
}))

jest.mock("../../lib/logger", () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}))

import type { SubscriberArgs } from "@medusajs/framework"

import { resetPomEventProcessorsForTests } from "../../loaders/pom-events-worker"
import { POM_EVENTS, POM_EVENTS_QUEUE } from "../../modules/pom/types"
import handler, { config } from "../pom-purchase-order"

function event(name: string) {
  return {
    event: { name, data: { id: "po_1" } },
  } as unknown as SubscriberArgs<Record<string, unknown>>
}

describe("pom-purchase-order subscriber", () => {
  beforeEach(() => {
    resetPomEventProcessorsForTests()
    mockRegisterProcessor.mockClear()
    mockEnqueue.mockClear()
  })

  it("registers a processor for every subscribed event before enqueuing", async () => {
    await handler(event(POM_EVENTS.PO_APPROVED))

    const registered = mockRegisterProcessor.mock.calls.map((c) => c[1])
    expect(new Set(registered)).toEqual(new Set(config.event as string[]))
    for (const call of mockRegisterProcessor.mock.calls) {
      expect(call[0]).toBe(POM_EVENTS_QUEUE)
    }
    expect(mockEnqueue).toHaveBeenCalledWith(POM_EVENTS_QUEUE, POM_EVENTS.PO_APPROVED, {
      id: "po_1",
    })
    expect(mockRegisterProcessor.mock.invocationCallOrder[0]).toBeLessThan(
      mockEnqueue.mock.invocationCallOrder[0]
    )
  })

  it("registers only once per process", async () => {
    await handler(event(POM_EVENTS.PO_CREATED))
    const afterFirst = mockRegisterProcessor.mock.calls.length
    await handler(event(POM_EVENTS.PO_CLOSED))

    expect(mockRegisterProcessor.mock.calls.length).toBe(afterFirst)
    expect(mockEnqueue).toHaveBeenCalledTimes(2)
  })
})
