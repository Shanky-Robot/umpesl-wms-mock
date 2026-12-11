import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { requestLoggingMiddleware } from "../request-logging-middleware"
import { logger } from "../logger"

jest.mock("../logger", () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}))

function makeReq(overrides: Record<string, unknown> = {}): MedusaRequest {
  return {
    method: "GET",
    path: "/admin/orders",
    requestId: "test-id-123",
    ...overrides,
  } as unknown as MedusaRequest
}

/** The fake response: a MedusaResponse plus `emit`, used to fire `finish`. */
type FakeResponse = MedusaResponse & { emit: (event: string) => void }

function makeRes(statusCode = 200): FakeResponse {
  const listeners: Record<string, Array<() => void>> = {}
  const res = {
    statusCode,
    json: jest.fn().mockReturnThis(),
    on(event: string, cb: () => void) {
      listeners[event] = listeners[event] ?? []
      listeners[event].push(cb)
    },
    emit(event: string) {
      listeners[event]?.forEach((cb) => cb())
    },
  }
  return res as unknown as FakeResponse
}

describe("requestLoggingMiddleware", () => {
  beforeEach(() => jest.clearAllMocks())

  it("calls next() immediately", () => {
    const next = jest.fn()
    requestLoggingMiddleware(makeReq(), makeRes(), next)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it("does not log before the response finishes", () => {
    requestLoggingMiddleware(makeReq(), makeRes(), jest.fn())
    expect(logger.info).not.toHaveBeenCalled()
    expect(logger.warn).not.toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()
  })

  it("logs info for 2xx responses", () => {
    const res = makeRes(200)
    requestLoggingMiddleware(makeReq(), res, jest.fn())
    res.emit("finish")

    expect(logger.info).toHaveBeenCalledTimes(1)
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining("Method: GET"),
    )
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining("Status: 200"),
    )
  })

  it("logs info for 3xx responses", () => {
    const res = makeRes(301)
    requestLoggingMiddleware(makeReq({ method: "GET", path: "/store" }), res, jest.fn())
    res.emit("finish")

    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining("Status: 301"),
    )
  })

  it("logs warn for 4xx responses", () => {
    const res = makeRes(403)
    requestLoggingMiddleware(makeReq({ method: "POST", path: "/admin/vendors" }), res, jest.fn())
    res.emit("finish")

    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("Method: POST"),
    )
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("Status: 403"),
    )
    expect(logger.info).not.toHaveBeenCalled()
  })

  it("logs error for 5xx responses", () => {
    const res = makeRes(500)
    requestLoggingMiddleware(makeReq({ method: "GET", path: "/admin/orders" }), res, jest.fn())
    res.emit("finish")

    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining("Status: 500"),
    )
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it("includes duration in the log message", () => {
    const res = makeRes(200)
    requestLoggingMiddleware(makeReq(), res, jest.fn())
    res.emit("finish")

    expect(logger.info).toHaveBeenCalledWith(
      expect.stringMatching(/Duration: \d+ms/),
    )
  })

  it("includes path in the log message", () => {
    const res = makeRes(200)
    requestLoggingMiddleware(makeReq({ path: "/admin/custom" }), res, jest.fn())
    res.emit("finish")

    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining("Path: /admin/custom"),
    )
  })
})
