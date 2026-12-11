/**
 * POST /auth/logout-all — sign out everywhere.
 *
 * Guarantees:
 *  - no authenticated actor → 401 and nothing is revoked;
 *  - an authenticated user loses every refresh token, every better-auth
 *    session on any of their identities, and every outstanding JWT (via the
 *    issued-before cut-off sized to the access-token lifetime);
 *  - a failed session delete does not stop the other revocations.
 */

jest.mock("../../../../lib/auth/refresh-tokens", () => ({
  revokeAllUserTokens: jest.fn(async () => 3),
}))

jest.mock("../../../../lib/auth/ban-enforcement", () => ({
  revokeTokensIssuedBefore: jest.fn(async () => undefined),
}))

jest.mock("../../../../lib/auth/access-token-ttl", () => ({
  accessTokenTtlSeconds: () => 900,
}))

jest.mock("../../../../lib/logger", () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}))

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { revokeAllUserTokens } from "../../../../lib/auth/refresh-tokens"
import { revokeTokensIssuedBefore } from "../../../../lib/auth/ban-enforcement"
import { POST } from "../route"

function makeReqRes(actorId: string | undefined, raw: jest.Mock) {
  const scope = {
    resolve: jest.fn((key: unknown) => {
      if (key === ContainerRegistrationKeys.PG_CONNECTION) {
        return { raw }
      }
      return {} // UAM (best-effort)
    }),
  }
  const req = {
    scope,
    auth_context: actorId ? { actor_id: actorId } : undefined,
  } as never
  const res = {
    status: jest.fn(() => res),
    json: jest.fn(() => res),
  }
  return { req, res }
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe("POST /auth/logout-all", () => {
  it("answers 401 and revokes nothing without an authenticated actor", async () => {
    const raw = jest.fn()
    const { req, res } = makeReqRes(undefined, raw)
    await POST(req, res as never)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(revokeAllUserTokens).not.toHaveBeenCalled()
    expect(raw).not.toHaveBeenCalled()
    expect(revokeTokensIssuedBefore).not.toHaveBeenCalled()
  })

  it("revokes refresh tokens, better-auth sessions and outstanding JWTs", async () => {
    const raw = jest.fn(async () => ({ rowCount: 2 }))
    const { req, res } = makeReqRes("user_1", raw)
    await POST(req, res as never)

    expect(revokeAllUserTokens).toHaveBeenCalledWith("user_1", {})
    const [sql, bindings] = raw.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).toMatch(/delete from auth_session/)
    expect(sql).toMatch(/app_metadata->>'user_id' = \?/)
    expect(bindings).toEqual(["user_1"])
    expect(revokeTokensIssuedBefore).toHaveBeenCalledWith("user_1", 900)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        revoked_tokens: 3,
        revoked_sessions: 2,
      })
    )
  })

  it("still cuts off JWTs when the session delete fails", async () => {
    const raw = jest.fn(async () => {
      throw new Error("db down")
    })
    const { req, res } = makeReqRes("user_1", raw)
    await POST(req, res as never)
    expect(revokeTokensIssuedBefore).toHaveBeenCalledWith("user_1", 900)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, revoked_sessions: 0 })
    )
  })
})
