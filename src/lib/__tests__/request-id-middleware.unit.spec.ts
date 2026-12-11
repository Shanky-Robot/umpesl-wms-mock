import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { requestIdMiddleware } from "../request-id-middleware"

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function makeReq(headers: Record<string, string> = {}): MedusaRequest {
  return { headers, requestId: undefined } as unknown as MedusaRequest
}

/** The fake response: records headers it was asked to set. */
type FakeResponse = MedusaResponse & { headers: Record<string, string> }

function makeRes(): FakeResponse {
  const headers: Record<string, string> = {}
  return {
    headers,
    locals: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      headers[name] = value
    },
  } as unknown as FakeResponse
}

describe("requestIdMiddleware", () => {
  it("generates a UUID when no X-Request-Id header is present", () => {
    const req = makeReq()
    const res = makeRes()
    const next = jest.fn()

    requestIdMiddleware(req, res, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(req.requestId).toMatch(UUID_REGEX)
    expect(res.headers["X-Request-Id"]).toBe(req.requestId)
    expect(res.locals.requestId).toBe(req.requestId)
  })

  it("uses the incoming X-Request-Id header when provided", () => {
    const clientId = "my-trace-id-123"
    const req = makeReq({ "x-request-id": clientId })
    const res = makeRes()
    const next = jest.fn()

    requestIdMiddleware(req, res, next)

    expect(req.requestId).toBe(clientId)
    expect(res.headers["X-Request-Id"]).toBe(clientId)
    expect(res.locals.requestId).toBe(clientId)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it("always calls next()", () => {
    const next = jest.fn()
    requestIdMiddleware(makeReq(), makeRes(), next)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it("generates a different ID for each request", () => {
    const req1 = makeReq()
    const req2 = makeReq()
    requestIdMiddleware(req1, makeRes(), jest.fn())
    requestIdMiddleware(req2, makeRes(), jest.fn())

    expect(req1.requestId).not.toBe(req2.requestId)
  })
})
