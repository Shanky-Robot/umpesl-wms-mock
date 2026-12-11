/**
 * Approval-request routes are super-admin only until the redesign.
 *
 * Regression: `/admin/approval-requests*` and `/admin/me/pending-approvals`
 * had no authorization, so any signed-in user could approve any request.
 */

jest.mock("../../api-errors", () => ({
  ApiErrorCode: {
    UNAUTHORIZED: "UNAUTHORIZED",
    FORBIDDEN: "FORBIDDEN",
    SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
  },
  sendError: jest.fn(),
}))

jest.mock("../../logger", () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}))

import { sendError } from "../../api-errors"
import { superAdminOnlyMiddleware } from "../super-admin-only-middleware"

function makeReq(actorId: string | undefined, roles: string[] | Error) {
  const getUserRoleNames = jest.fn(async () => {
    if (roles instanceof Error) throw roles
    return roles
  })
  return {
    auth_context: actorId ? { actor_id: actorId } : undefined,
    scope: { resolve: jest.fn(() => ({ getUserRoleNames })) },
  } as never
}

beforeEach(() => jest.clearAllMocks())

describe("superAdminOnlyMiddleware", () => {
  it("lets a super admin through", async () => {
    const next = jest.fn()
    await superAdminOnlyMiddleware(makeReq("u1", ["user", "super_admin"]), {} as never, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(sendError).not.toHaveBeenCalled()
  })

  it("refuses any other signed-in user with 403", async () => {
    const next = jest.fn()
    const res = {} as never
    await superAdminOnlyMiddleware(makeReq("u2", ["Store Manager", "user"]), res, next)
    expect(next).not.toHaveBeenCalled()
    expect(sendError).toHaveBeenCalledWith(res, "FORBIDDEN", expect.any(String), 403)
  })

  it("refuses an unauthenticated request with 401", async () => {
    const next = jest.fn()
    const res = {} as never
    await superAdminOnlyMiddleware(makeReq(undefined, []), res, next)
    expect(next).not.toHaveBeenCalled()
    expect(sendError).toHaveBeenCalledWith(res, "UNAUTHORIZED", expect.any(String), 401)
  })

  it("fails closed (503) when roles cannot be read", async () => {
    const next = jest.fn()
    const res = {} as never
    await superAdminOnlyMiddleware(makeReq("u3", new Error("db down")), res, next)
    expect(next).not.toHaveBeenCalled()
    expect(sendError).toHaveBeenCalledWith(res, "SERVICE_UNAVAILABLE", expect.any(String), 503)
  })
})
