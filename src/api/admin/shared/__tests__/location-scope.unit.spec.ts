/**
 * F4.1 SC-1 — location scoping for distribution list endpoints.
 *
 * Guarantees:
 *  - super_admin, `<resource>.read_all`, and `read` + `manage_all` see every
 *    location (no filter);
 *  - everyone else is narrowed to rows touching one of their assigned
 *    locations (`scopes.location`),
 *    across every location column (both ends of an indent / GRN);
 *  - caller-supplied filters still apply, and can only narrow;
 *  - no auth context or no assigned locations matches nothing (fail closed).
 */

import { UAM_MODULE } from "@cortex/uam"

import { applyLocationScope, resolveLocationScope } from "../location-scope"

function makeReq(opts: {
  authContext?: {
    userId: string
    userRoles?: string[]
    userAttributes?: Record<string, unknown>
  }
  permissions?: Record<string, Record<string, boolean>>
}) {
  const getUserPermissions = jest.fn(async () => opts.permissions ?? {})
  const req = {
    authContext: opts.authContext,
    scope: {
      resolve: jest.fn((key: string) => {
        if (key === UAM_MODULE) return { getUserPermissions }
        throw new Error(`unexpected resolve: ${key}`)
      }),
    },
  }
  return { req: req as never, getUserPermissions }
}

describe("resolveLocationScope", () => {
  it("is unrestricted for super_admin without consulting UAM", async () => {
    const { req, getUserPermissions } = makeReq({
      authContext: { userId: "u1", userRoles: ["user", "super_admin"] },
    })
    expect(await resolveLocationScope(req, "indent")).toEqual({
      unrestricted: true,
    })
    expect(getUserPermissions).not.toHaveBeenCalled()
  })

  it("is unrestricted with the resource's read_all (head office)", async () => {
    const { req } = makeReq({
      authContext: { userId: "u1", userRoles: ["user"] },
      permissions: { indent: { read: true, read_all: true } },
    })
    expect(await resolveLocationScope(req, "indent")).toEqual({
      unrestricted: true,
    })
  })

  it("is unrestricted with read + manage_all (act everywhere)", async () => {
    const { req } = makeReq({
      authContext: { userId: "u1", userRoles: ["user"] },
      permissions: { indent: { read: true, manage_all: true } },
    })
    expect(await resolveLocationScope(req, "indent")).toEqual({
      unrestricted: true,
    })
  })

  it("does not let read_all on another resource leak across", async () => {
    const { req } = makeReq({
      authContext: {
        userId: "u1",
        userAttributes: { scopes: { location: ["sloc_a"] } },
      },
      permissions: { grn: { read_all: true }, indent: { read: true } },
    })
    expect(await resolveLocationScope(req, "indent")).toEqual({
      unrestricted: false,
      ids: ["sloc_a"],
    })
  })

  it("narrows a store user to their assigned locations", async () => {
    const { req } = makeReq({
      authContext: {
        userId: "u1",
        userRoles: ["user"],
        userAttributes: { scopes: { location: ["sloc_a", "sloc_b", "", 7] } },
      },
      permissions: { indent: { read: true } },
    })
    expect(await resolveLocationScope(req, "indent")).toEqual({
      unrestricted: false,
      ids: ["sloc_a", "sloc_b"],
    })
  })

  it("fails closed without an authorization context", async () => {
    const { req } = makeReq({})
    expect(await resolveLocationScope(req, "indent")).toEqual({
      unrestricted: false,
      ids: [],
    })
  })
})

describe("applyLocationScope", () => {
  const fields = ["store_location_id", "warehouse_location_id"]

  it("leaves filters untouched when unrestricted", () => {
    const filters = { status: "submitted" }
    expect(applyLocationScope(filters, { unrestricted: true }, fields)).toBe(
      filters
    )
  })

  it("matches either end of the record", () => {
    expect(
      applyLocationScope(
        {},
        { unrestricted: false, ids: ["sloc_a"] },
        fields
      )
    ).toEqual({
      $or: [
        { store_location_id: { $in: ["sloc_a"] } },
        { warehouse_location_id: { $in: ["sloc_a"] } },
      ],
    })
  })

  it("ANDs the scope with caller filters so they can only narrow", () => {
    const scoped = applyLocationScope(
      { warehouse_location_id: "sloc_other" },
      { unrestricted: false, ids: ["sloc_a"] },
      fields
    )
    expect(scoped).toEqual({
      $and: [
        { warehouse_location_id: "sloc_other" },
        {
          $or: [
            { store_location_id: { $in: ["sloc_a"] } },
            { warehouse_location_id: { $in: ["sloc_a"] } },
          ],
        },
      ],
    })
  })

  it("matches nothing for a user with no assigned locations", () => {
    expect(
      applyLocationScope({}, { unrestricted: false, ids: [] }, [
        "location_id",
      ])
    ).toEqual({ $or: [{ location_id: { $in: [] } }] })
  })
})
