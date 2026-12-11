import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { MedusaContainer } from "@medusajs/framework/types"
/**
 * D.7 — revocation immediacy suite (core enforcement primitives).
 *
 * Encodes the standing guarantees behind D.2/D.3/D.4:
 *  - a denylisted (revoked) actor is blocked, reason "revoked";
 *  - a DB-banned actor is blocked, reason "banned";
 *  - the short-TTL ban-state cache short-circuits the DB read;
 *  - the pre-auth middleware rejects blocked principals BEFORE next() and
 *    fails OPEN (never locks the admin out) on an unexpected error;
 *  - denylist add / remove / cache-invalidation hit the right Redis keys.
 *
 * Redis + the PG connection are faked so this runs in the CI unit gate. The
 * full HTTP round-trip flavor is deferred — see project_integration_http_harness_broken.
 */

// ── Mocks (hoisted; factory refs must be `mock`-prefixed) ────────────────────
let mockRedisClient: {
  get: jest.Mock
  set: jest.Mock
  del: jest.Mock
  exists: jest.Mock
}

jest.mock("../../../services/cache/redis.service", () => ({
  redisService: { getClient: () => mockRedisClient },
}))

jest.mock("../../api-errors", () => ({
  ApiErrorCode: { FORBIDDEN: "FORBIDDEN" },
  sendError: jest.fn(),
}))

jest.mock("../../logger", () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}))

import { sendError } from "../../api-errors"
import {
  banEnforcementMiddleware,
  checkPrincipalBlocked,
  denylistActor,
  invalidateBanStateCache,
  removeActorFromDenylist,
  revokeTokensIssuedBefore,
} from "../ban-enforcement"

const ACTOR = "user_123"
const DENYLIST_KEY = `jwt_denylist:${ACTOR}`
const VALID_AFTER_KEY = `jwt_valid_after:${ACTOR}`

/** Unsigned JWT-shaped string carrying `iat` (the middleware only decodes). */
function bearerWithIat(iat: number): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
  return `Bearer ${enc({ alg: "HS256" })}.${enc({ actor_id: ACTOR, iat })}.sig`
}
const BAN_STATE_KEY = `ban_state:${ACTOR}`
const DELETED_STATE_KEY = `deleted_state:${ACTOR}`

/**
 * Seed marking the account as present (not deleted) via the cache, so a test
 * that only cares about ban state does not also trip the account-deleted
 * check. `checkPrincipalBlocked` evaluates deleted BEFORE banned, and that
 * check's DB read has the OPPOSITE empty-result meaning to the ban read (no
 * active identity row ⇒ deleted), so an unseeded "clean" actor would otherwise
 * be reported as `{ blocked: true, reason: "deleted" }`.
 */
const NOT_DELETED = { [DELETED_STATE_KEY]: "0" }

/** In-memory Redis fake covering the surface ban-enforcement uses. */
function makeRedis(seed: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(seed))
  return {
    store,
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    set: jest.fn(async (k: string, v: string) => {
      store.set(k, String(v))
      return "OK"
    }),
    del: jest.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
    exists: jest.fn(async (k: string) => (store.has(k) ? 1 : 0)),
  }
}

/**
 * Container whose PG_CONNECTION.raw() answers per query kind.
 *
 * `checkPrincipalBlocked` issues TWO different reads against `auth_identity`,
 * and their empty-result semantics are inverted:
 *
 *   - account-deleted (no `banned = true` clause): rows EMPTY ⇒ deleted
 *   - ban state       (`banned = true`):           rows EMPTY ⇒ not banned
 *
 * A single fixed row set therefore cannot serve both — returning `[]` for
 * everything means "not banned" AND "deleted" simultaneously. The queries are
 * told apart by the `banned = true` clause.
 *
 * @param opts.identityExists - an active identity row exists (⇒ not deleted)
 * @param opts.banned - an active ban row exists
 */
function makeContainer(
  opts: { identityExists?: boolean; banned?: boolean } = {}
) {
  const { identityExists = true, banned = false } = opts
  const raw = jest.fn(async (sql: string) => {
    const isBanQuery = /banned\s*=\s*true/.test(sql)
    if (isBanQuery) {
      return { rows: banned ? [{ "1": 1 }] : [] }
    }
    return { rows: identityExists ? [{ "1": 1 }] : [] }
  })
  return {
    container: { resolve: jest.fn(() => ({ raw })) } as unknown as MedusaContainer,
    raw,
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  mockRedisClient = makeRedis()
})

describe("checkPrincipalBlocked (D.2/D.3)", () => {
  it("passes a clean actor (not denylisted, not deleted, not banned in DB)", async () => {
    mockRedisClient = makeRedis()
    const { container, raw } = makeContainer({
      identityExists: true,
      banned: false,
    })
    const result = await checkPrincipalBlocked(container, ACTOR)
    expect(result).toEqual({ blocked: false })
    // Both authoritative reads ran: account-deleted, then ban state.
    expect(raw).toHaveBeenCalledTimes(2)
  })

  it("blocks a denylisted actor with reason 'revoked' (denylist wins, no DB hit)", async () => {
    mockRedisClient = makeRedis({ [DENYLIST_KEY]: "1" })
    const { container, raw } = makeContainer({ banned: true })
    const result = await checkPrincipalBlocked(container, ACTOR)
    expect(result).toEqual({ blocked: true, reason: "revoked" })
    expect(raw).not.toHaveBeenCalled() // short-circuits before the later checks
  })

  it("blocks a deleted account with reason 'deleted', outranking a ban", async () => {
    // No active identity row remains AND the actor is banned — "deleted" wins,
    // because a still-valid stateless JWT for a removed user must stop
    // authorizing immediately (self-delete does not log the session out).
    mockRedisClient = makeRedis()
    const { container } = makeContainer({
      identityExists: false,
      banned: true,
    })
    const result = await checkPrincipalBlocked(container, ACTOR)
    expect(result).toEqual({ blocked: true, reason: "deleted" })
  })

  it("blocks a DB-banned actor with reason 'banned'", async () => {
    mockRedisClient = makeRedis(NOT_DELETED) // no denylist, no ban cache
    const { container } = makeContainer({ banned: true })
    const result = await checkPrincipalBlocked(container, ACTOR)
    expect(result).toEqual({ blocked: true, reason: "banned" })
    // caches the fresh state for subsequent requests
    expect(mockRedisClient.set).toHaveBeenCalledWith(
      BAN_STATE_KEY,
      "1",
      "EX",
      expect.any(Number)
    )
  })

  it("uses the ban-state cache ('1') without touching the DB", async () => {
    mockRedisClient = makeRedis({ ...NOT_DELETED, [BAN_STATE_KEY]: "1" })
    const { container, raw } = makeContainer()
    const result = await checkPrincipalBlocked(container, ACTOR)
    expect(result).toEqual({ blocked: true, reason: "banned" })
    expect(raw).not.toHaveBeenCalled()
  })

  it("uses the ban-state cache ('0') without touching the DB", async () => {
    mockRedisClient = makeRedis({ ...NOT_DELETED, [BAN_STATE_KEY]: "0" })
    const { container, raw } = makeContainer({ banned: true })
    const result = await checkPrincipalBlocked(container, ACTOR)
    expect(result).toEqual({ blocked: false })
    expect(raw).not.toHaveBeenCalled()
  })

  it("matches the actor as a user OR a customer, so store customers are covered", async () => {
    mockRedisClient = makeRedis(NOT_DELETED)
    const { container, raw } = makeContainer({ banned: true })
    const result = await checkPrincipalBlocked(container, "cus_456")
    expect(result).toEqual({ blocked: true, reason: "banned" })
    const [sql, bindings] = raw.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).toMatch(/app_metadata->>'customer_id'/)
    expect(bindings).toEqual(["cus_456", "cus_456"])
  })

  it("blocks a token issued before the sign-out-everywhere cut-off as 'revoked'", async () => {
    mockRedisClient = makeRedis({ ...NOT_DELETED, [VALID_AFTER_KEY]: "1000" })
    const { container, raw } = makeContainer()
    const result = await checkPrincipalBlocked(container, ACTOR, 999)
    expect(result).toEqual({ blocked: true, reason: "revoked" })
    expect(raw).not.toHaveBeenCalled()
  })

  it("accepts a token issued at or after the cut-off (the user's next login)", async () => {
    mockRedisClient = makeRedis({
      ...NOT_DELETED,
      [BAN_STATE_KEY]: "0",
      [VALID_AFTER_KEY]: "1000",
    })
    const { container } = makeContainer()
    expect(await checkPrincipalBlocked(container, ACTOR, 1000)).toEqual({
      blocked: false,
    })
  })
})

describe("denylist / cache primitives (D.3/D.4)", () => {
  it("denylistActor sets the denylist key with a TTL", async () => {
    await denylistActor(ACTOR, 900)
    expect(mockRedisClient.set).toHaveBeenCalledWith(
      DENYLIST_KEY,
      "1",
      "EX",
      900
    )
  })

  it("removeActorFromDenylist deletes the denylist key (D.4 unban)", async () => {
    await removeActorFromDenylist(ACTOR)
    expect(mockRedisClient.del).toHaveBeenCalledWith(DENYLIST_KEY)
  })

  it("invalidateBanStateCache deletes the ban-state key", async () => {
    await invalidateBanStateCache(ACTOR)
    expect(mockRedisClient.del).toHaveBeenCalledWith(BAN_STATE_KEY)
  })

  it("revokeTokensIssuedBefore stores the current epoch-seconds cut-off with a TTL", async () => {
    const before = Math.floor(Date.now() / 1000)
    await revokeTokensIssuedBefore(ACTOR, 900)
    const [key, value, ex, ttl] = mockRedisClient.set.mock.calls[0]
    expect([key, ex, ttl]).toEqual([VALID_AFTER_KEY, "EX", 900])
    expect(Number(value)).toBeGreaterThanOrEqual(before)
  })
})

describe("banEnforcementMiddleware (D.2 — reject in <=1 request)", () => {
  function makeReqRes(actorId?: string) {
    const req = {
      // Default: an active, unbanned identity — i.e. a clean principal.
      scope: makeContainer().container,
      method: "GET",
      path: "/admin/x",
      auth_context: actorId ? { actor_id: actorId } : undefined,
    } as unknown as MedusaRequest
    const res = {} as unknown as MedusaResponse
    const next = jest.fn()
    return { req, res, next }
  }

  it("passes through when there is no authenticated actor", async () => {
    const { req, res, next } = makeReqRes(undefined)
    await banEnforcementMiddleware(req, res, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(sendError).not.toHaveBeenCalled()
  })

  it("blocks a denylisted principal with 403 reason 'revoked' and does NOT call next()", async () => {
    mockRedisClient = makeRedis({ [DENYLIST_KEY]: "1" })
    const { req, res, next } = makeReqRes(ACTOR)
    await banEnforcementMiddleware(req, res, next)
    expect(next).not.toHaveBeenCalled()
    expect(sendError).toHaveBeenCalledWith(
      res,
      "FORBIDDEN",
      expect.stringMatching(/revoked/i),
      403,
      { reason: "revoked" }
    )
  })

  it("blocks a DB-banned principal with 403 reason 'banned'", async () => {
    mockRedisClient = makeRedis(NOT_DELETED)
    const { req, res, next } = makeReqRes(ACTOR)
    // override the container so PG says banned
    req.scope = makeContainer({ banned: true }).container
    await banEnforcementMiddleware(req, res, next)
    expect(next).not.toHaveBeenCalled()
    expect(sendError).toHaveBeenCalledWith(
      res,
      "FORBIDDEN",
      expect.stringMatching(/banned/i),
      403,
      { reason: "banned" }
    )
  })

  it("passes a clean principal through to next()", async () => {
    mockRedisClient = makeRedis()
    const { req, res, next } = makeReqRes(ACTOR)
    await banEnforcementMiddleware(req, res, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(sendError).not.toHaveBeenCalled()
  })

  it("rejects a bearer JWT issued before logout-all with 403 reason 'revoked'", async () => {
    mockRedisClient = makeRedis({ ...NOT_DELETED, [VALID_AFTER_KEY]: "2000" })
    const { req, res, next } = makeReqRes(ACTOR)
    req.headers = { authorization: bearerWithIat(1999) }
    await banEnforcementMiddleware(req, res, next)
    expect(next).not.toHaveBeenCalled()
    expect(sendError).toHaveBeenCalledWith(
      res,
      "FORBIDDEN",
      expect.stringMatching(/revoked/i),
      403,
      { reason: "revoked" }
    )
  })

  it("lets a bearer JWT issued after logout-all through", async () => {
    mockRedisClient = makeRedis({ ...NOT_DELETED, [VALID_AFTER_KEY]: "2000" })
    const { req, res, next } = makeReqRes(ACTOR)
    req.headers = { authorization: bearerWithIat(2001) }
    await banEnforcementMiddleware(req, res, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(sendError).not.toHaveBeenCalled()
  })

  it("FAILS OPEN (calls next, no error) when the block check throws — never locks the admin out", async () => {
    // Redis throws AND the DB throws → checkPrincipalBlocked rejects internally.
    mockRedisClient = {
      get: jest.fn(async () => {
        throw new Error("redis down")
      }),
      set: jest.fn(),
      del: jest.fn(),
      exists: jest.fn(async () => {
        throw new Error("redis down")
      }),
    }
    const { req, res, next } = makeReqRes(ACTOR)
    req.scope = {
      resolve: () => ({
        raw: jest.fn(async () => {
          throw new Error("db down")
        }),
      }),
    } as unknown as MedusaContainer
    await banEnforcementMiddleware(req, res, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(sendError).not.toHaveBeenCalled()
  })
})
