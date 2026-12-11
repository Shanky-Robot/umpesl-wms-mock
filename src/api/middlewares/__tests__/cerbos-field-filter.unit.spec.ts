/**
 * Cerbos field authorization middlewares.
 *
 * Guarantees:
 *  - the principal carries the permission matrix (`custom_permissions`) and
 *    the baseline `user` role — without them no DB grant such as
 *    `view_financials` could ever match;
 *  - every record in a resource-named response is filtered (F4.1 SC-2);
 *  - error responses and unauthenticated requests pass through;
 *  - field-auth failures fail CLOSED (503) on reads and writes;
 *  - write payloads lose only the fields the caller may not edit.
 */

const mockFilterArray = jest.fn()
const mockFilterData = jest.fn()
const mockValidate = jest.fn()

jest.mock("../../../services/authorization/cerbos-field-auth.service", () => ({
  cerbosFieldAuthService: {
    filterArray: (...a: unknown[]) => mockFilterArray(...a),
    filterData: (...a: unknown[]) => mockFilterData(...a),
    validateUpdatePayload: (...a: unknown[]) => mockValidate(...a),
  },
}))

const mockEnsureProvider = jest.fn()
jest.mock("../../../services/authorization/uam-field-definition-provider", () => ({
  ensureUamFieldDefinitionProvider: (...a: unknown[]) => mockEnsureProvider(...a),
}))

jest.mock("../../../lib/logger", () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}))

import {
  withoutUndefined,
  buildFieldPrincipal,
  cerbosFieldFilterMiddleware,
  cerbosFieldValidateMiddleware,
} from "../cerbos-field-filter.middleware"

const PERMS = { vendor_item: { read: true } }

function makeReq(opts: { actor?: string; body?: unknown; method?: string; uamFails?: boolean } = {}) {
  const uam = {
    getUserRoleNames: jest.fn(async () => {
      if (opts.uamFails) throw new Error("uam down")
      return ["Store Manager"]
    }),
    getUserAttributes: jest.fn(async () => ({ department: "stores" })),
    getUserPermissions: jest.fn(async () => PERMS),
  }
  return {
    auth_context: opts.actor === undefined ? { actor_id: "user_1" } : opts.actor ? { actor_id: opts.actor } : undefined,
    method: opts.method ?? "GET",
    body: opts.body,
    scope: { resolve: jest.fn(() => uam) },
  } as never
}

function makeRes() {
  const sent: { status: number; body: unknown }[] = []
  const res = {
    statusCode: 200,
    status: jest.fn((code: number) => {
      res.statusCode = code
      return res
    }),
    json: jest.fn((body: unknown) => {
      sent.push({ status: res.statusCode, body })
      return res
    }),
  }
  return { res, sent }
}

/** Mimics the service: hides unit_price. */
const hide = (r: Record<string, unknown>) => {
  const { unit_price: _gone, ...rest } = r
  return { data: rest, hiddenFields: ["unit_price"], maskedFields: [], viewOnlyFields: [], editableFields: [], permissions: {} }
}

beforeEach(() => {
  jest.clearAllMocks()
  mockFilterArray.mockImplementation(async ({ records }: { records: Record<string, unknown>[] }) => records.map(hide))
  mockFilterData.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => hide(data))
})

describe("buildFieldPrincipal", () => {
  it("adds the baseline user role and the permission matrix", async () => {
    const p = await buildFieldPrincipal(makeReq(), "user_1")
    expect(p.roles).toEqual(["Store Manager", "user"])
    expect(p.attributes).toMatchObject({ department: "stores", custom_permissions: PERMS })
  })

  it("strips undefined attributes, which Cerbos cannot decode", async () => {
    // UAM returns `department: undefined` for users with no department; one
    // such key used to fail every field check (all confidential fields hidden
    // from everyone, super_admin included).
    const req = makeReq() as unknown as {
      scope: { resolve: jest.Mock }
    }
    const uam = req.scope.resolve()
    uam.getUserAttributes.mockResolvedValueOnce({
      department: undefined,
      seniority_level: "junior",
    })
    const p = await buildFieldPrincipal(req as never, "user_1")
    expect(p.attributes).not.toHaveProperty("department")
    expect(p.attributes).toMatchObject({ seniority_level: "junior" })
    expect(JSON.stringify(p.attributes)).toBe(
      JSON.stringify(withoutUndefined(p.attributes))
    )
  })
})

describe("withoutUndefined", () => {
  it("drops undefined keys and array items at any depth", () => {
    expect(
      withoutUndefined({ a: undefined, b: { c: undefined, d: 1 }, e: [1, undefined] })
    ).toEqual({ b: { d: 1 }, e: [1] })
  })
})

describe("cerbosFieldFilterMiddleware", () => {
  async function run(req: never, body: unknown, status = 200) {
    const { res, sent } = makeRes()
    res.statusCode = status
    const next = jest.fn()
    await cerbosFieldFilterMiddleware("vendor_item")(req, res as never, next)
    expect(next).toHaveBeenCalledTimes(1)
    await (res.json as unknown as (b: unknown) => Promise<unknown>)(body)
    return sent
  }

  it("filters a resource-named list (SC-2: no unit_price for a store user)", async () => {
    const sent = await run(makeReq(), { vendor_items: [{ id: "vi_1", unit_price: 1000 }], count: 1 })
    expect(sent[0].body).toMatchObject({ vendor_items: [{ id: "vi_1" }], count: 1 })
    const call = mockFilterArray.mock.calls[0][0] as { module: string; principal: { roles: string[] } }
    expect(call.module).toBe("vendor_item")
    expect(call.principal.roles).toContain("user")
  })

  it("wires the UAM field catalogue before filtering", async () => {
    const req = makeReq()
    await run(req, { vendor_items: [{ id: "vi_1", unit_price: 1000 }] })
    expect(mockEnsureProvider).toHaveBeenCalledWith(
      (req as unknown as { scope: unknown }).scope
    )
  })

  it("fails closed with 503 when the field catalogue cannot be wired", async () => {
    mockEnsureProvider.mockImplementationOnce(() => {
      throw new Error("uam not registered")
    })
    const sent = await run(makeReq(), { vendor_items: [{ id: "vi_1", unit_price: 1 }] })
    expect(sent[0].status).toBe(503)
    expect(JSON.stringify(sent[0].body)).not.toContain("unit_price")
  })

  it("passes error responses through untouched", async () => {
    const body = { error: { code: "FORBIDDEN" } }
    const sent = await run(makeReq(), body, 403)
    expect(sent[0].body).toBe(body)
    expect(mockFilterArray).not.toHaveBeenCalled()
  })

  it("fails closed with 503 when the principal cannot be built", async () => {
    const sent = await run(makeReq({ uamFails: true }), { vendor_items: [{ id: "vi_1", unit_price: 1 }] })
    expect(sent[0].status).toBe(503)
    expect(JSON.stringify(sent[0].body)).not.toContain("unit_price")
  })

  it("does nothing for unauthenticated requests", async () => {
    const { res } = makeRes()
    const originalJson = res.json
    const next = jest.fn()
    await cerbosFieldFilterMiddleware("vendor_item")(makeReq({ actor: "" }), res as never, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(res.json).toBe(originalJson)
  })
})

describe("cerbosFieldValidateMiddleware", () => {
  it("drops only the fields the caller may not edit", async () => {
    mockValidate.mockResolvedValue({ valid: { lead_time_days: 3, lines: [] }, rejected: ["unit_price"] })
    const req = makeReq({ method: "POST", body: { lead_time_days: 3, unit_price: 9, lines: [] } }) as unknown as { body: unknown }
    const { res } = makeRes()
    const next = jest.fn()
    await cerbosFieldValidateMiddleware("vendor_item")(req as never, res as never, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(req.body).toEqual({ lead_time_days: 3, lines: [] })
  })

  it("leaves reads alone", async () => {
    const next = jest.fn()
    await cerbosFieldValidateMiddleware("vendor_item")(makeReq({ method: "GET", body: { a: 1 } }), makeRes().res as never, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(mockValidate).not.toHaveBeenCalled()
  })

  it("fails closed with 503 instead of letting an unvalidated write through", async () => {
    mockValidate.mockRejectedValue(new Error("cerbos down"))
    const { res, sent } = makeRes()
    const next = jest.fn()
    await cerbosFieldValidateMiddleware("vendor_item")(
      makeReq({ method: "PATCH", body: { unit_price: 1 } }),
      res as never,
      next
    )
    expect(next).not.toHaveBeenCalled()
    expect(sent[0].status).toBe(503)
  })
})
