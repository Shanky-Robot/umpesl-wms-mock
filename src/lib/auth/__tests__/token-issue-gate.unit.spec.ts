/**
 * Token-issue gate — a blocked principal is never handed a fresh JWT.
 *
 * Covers the login / bridge paths that mint without consulting ban state
 * (emailpass via the plugin's credential provider, `/auth/session/token`):
 *  - a banned, deleted or revoked principal gets a 403 and no token;
 *  - a clean principal's response passes through untouched;
 *  - responses without a token (2FA withheld, errors) are never inspected;
 *  - a lookup fault fails OPEN (the per-request ban middleware is the backstop).
 */

const mockCheckPrincipalBlocked = jest.fn()

jest.mock("../ban-enforcement", () => ({
  checkPrincipalBlocked: (...args: unknown[]) =>
    mockCheckPrincipalBlocked(...args),
}))

jest.mock("../../logger", () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}))

import { tokenIssueGateMiddleware } from "../token-issue-gate-middleware"

/** Unsigned JWT-shaped string; the gate only decodes the payload. */
function jwtFor(payload: Record<string, unknown>): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
  return `${enc({ alg: "HS256" })}.${enc(payload)}.sig`
}

/** A res whose json() records what finally reached the wire. */
function makeRes() {
  const sent: { status: number; body: unknown }[] = []
  const res: {
    statusCode: number
    status: jest.Mock
    json: (body: unknown) => unknown
    locals: Record<string, unknown>
  } = {
    statusCode: 200,
    locals: {},
    status: jest.fn(function (this: { statusCode: number }, code: number) {
      res.statusCode = code
      return res
    }),
    json: (body: unknown) => {
      sent.push({ status: res.statusCode, body })
      return res
    },
  }
  return { res, sent }
}

function run(body: unknown) {
  const { res, sent } = makeRes()
  const req = { scope: {}, method: "POST", path: "/auth/user/emailpass" }
  const next = jest.fn()
  tokenIssueGateMiddleware(req as never, res as never, next)
  expect(next).toHaveBeenCalledTimes(1)
  return { res, sent, response: res.json(body) }
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe("tokenIssueGateMiddleware", () => {
  it("withholds the token from a banned user with a 403 'banned'", async () => {
    mockCheckPrincipalBlocked.mockResolvedValue({ blocked: true, reason: "banned" })
    const { sent, response } = run({
      token: jwtFor({ actor_id: "user_1", app_metadata: { user_id: "user_1" } }),
    })
    await response
    expect(mockCheckPrincipalBlocked).toHaveBeenCalledWith({}, "user_1")
    expect(sent).toHaveLength(1)
    expect(sent[0].status).toBe(403)
    expect(JSON.stringify(sent[0].body)).not.toMatch(/token/)
    expect(sent[0].body).toMatchObject({
      error: { code: "FORBIDDEN", status: 403, details: { reason: "banned" } },
    })
  })

  it("checks the customer id for a customer token", async () => {
    mockCheckPrincipalBlocked.mockResolvedValue({ blocked: true, reason: "deleted" })
    const { sent, response } = run({
      token: jwtFor({ actor_id: "cus_9", app_metadata: { customer_id: "cus_9" } }),
    })
    await response
    expect(mockCheckPrincipalBlocked).toHaveBeenCalledWith({}, "cus_9")
    expect(sent[0].status).toBe(403)
  })

  it("passes a clean principal's token through unchanged", async () => {
    mockCheckPrincipalBlocked.mockResolvedValue({ blocked: false })
    const body = {
      token: jwtFor({ actor_id: "user_1", app_metadata: { user_id: "user_1" } }),
    }
    const { sent, response } = run(body)
    await response
    expect(sent).toEqual([{ status: 200, body }])
  })

  it("never inspects a tokenless response (e.g. 2FA withheld)", async () => {
    const { sent, response } = run({ two_factor_required: true })
    await response
    expect(mockCheckPrincipalBlocked).not.toHaveBeenCalled()
    expect(sent).toEqual([{ status: 200, body: { two_factor_required: true } }])
  })

  it("fails OPEN when the block check throws", async () => {
    mockCheckPrincipalBlocked.mockRejectedValue(new Error("redis down"))
    const body = { token: jwtFor({ actor_id: "user_1" }) }
    const { sent, response } = run(body)
    await response
    expect(sent).toEqual([{ status: 200, body }])
  })
})
