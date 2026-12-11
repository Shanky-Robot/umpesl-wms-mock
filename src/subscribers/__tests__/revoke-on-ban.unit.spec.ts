import type { SubscriberArgs } from "@medusajs/framework"
/**
 * D.7 — revocation immediacy suite (ban/unban fan-out subscriber).
 *
 * Encodes the D.3 (on ban: purge refresh tokens + denylist JWTs + invalidate
 * ban-state cache) and D.4 (on unban: clear the denylist + cache) guarantees.
 * The ban-enforcement + refresh-token helpers are mocked so this is a fast unit
 * test of the fan-out decisions.
 */

jest.mock("../../lib/auth/ban-enforcement", () => ({
  denylistActor: jest.fn(async () => undefined),
  invalidateBanStateCache: jest.fn(async () => undefined),
  removeActorFromDenylist: jest.fn(async () => undefined),
}))

jest.mock("../../lib/auth/refresh-tokens", () => ({
  revokeAllUserTokens: jest.fn(async () => 3),
}))

jest.mock("../../lib/env", () => ({ env: { ACCESS_TOKEN_TTL: "15m" } }))

jest.mock("../../lib/logger", () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}))

import {
  denylistActor,
  invalidateBanStateCache,
  removeActorFromDenylist,
} from "../../lib/auth/ban-enforcement"
import { revokeAllUserTokens } from "../../lib/auth/refresh-tokens"
import { logger } from "../../lib/logger"
import revokeOnBanHandler from "../revoke-on-ban"

const USER_ID = "user_123"

type BanEventArgs = SubscriberArgs<{ userId?: string; id?: string }>

function makeArgs(
  name: string,
  data: Record<string, unknown> | undefined,
): BanEventArgs {
  const container = { resolve: jest.fn(() => ({ id: "uam-service" })) }
  return {
    event: { name, data },
    container,
    pluginOptions: {},
  } as unknown as BanEventArgs
}

beforeEach(() => jest.clearAllMocks())

describe("revoke-on-ban subscriber", () => {
  it("on user.banned: purges refresh tokens, denylists JWTs (TTL from ACCESS_TOKEN_TTL), invalidates ban cache", async () => {
    await revokeOnBanHandler(makeArgs("user.banned", { userId: USER_ID }))

    expect(revokeAllUserTokens).toHaveBeenCalledWith(USER_ID, expect.anything())
    // "15m" → 900 seconds
    expect(denylistActor).toHaveBeenCalledWith(USER_ID, 900)
    expect(invalidateBanStateCache).toHaveBeenCalledWith(USER_ID)
    expect(removeActorFromDenylist).not.toHaveBeenCalled()
  })

  it("on user.unbanned: clears the denylist + ban cache, and does NOT re-purge or re-denylist", async () => {
    await revokeOnBanHandler(makeArgs("user.unbanned", { userId: USER_ID }))

    expect(removeActorFromDenylist).toHaveBeenCalledWith(USER_ID)
    expect(invalidateBanStateCache).toHaveBeenCalledWith(USER_ID)
    expect(revokeAllUserTokens).not.toHaveBeenCalled()
    expect(denylistActor).not.toHaveBeenCalled()
  })

  it("keys off event.data.userId (the ban/unban route payload); a user_id-only event is a safe no-op", async () => {
    // The cortex-core ban/unban routes emit { userId } (the Medusa user id).
    // A payload carrying only `user_id` therefore has no effect — contract test
    // so a route-side rename can't silently disable revocation.
    await revokeOnBanHandler(makeArgs("user.banned", { user_id: USER_ID }))
    expect(revokeAllUserTokens).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalled()
  })

  it("is a no-op with a warning when the event carries no user id", async () => {
    await revokeOnBanHandler(makeArgs("user.banned", {}))
    expect(logger.warn).toHaveBeenCalled()
    expect(revokeAllUserTokens).not.toHaveBeenCalled()
    expect(denylistActor).not.toHaveBeenCalled()
    expect(removeActorFromDenylist).not.toHaveBeenCalled()
  })

  it("is best-effort: a purge failure is logged and swallowed (never breaks the ban write)", async () => {
    ;(revokeAllUserTokens as jest.Mock).mockRejectedValueOnce(
      new Error("redis down")
    )
    await expect(
      revokeOnBanHandler(makeArgs("user.banned", { userId: USER_ID }))
    ).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalled()
  })
})
