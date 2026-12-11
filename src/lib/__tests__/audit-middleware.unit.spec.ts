import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { auditMiddleware } from "../audit-middleware"

// ── Mocks ─────────────────────────────────────────────────────────────────

let capturedLogInput: Record<string, unknown> | null = null

const mockUamService = {
  logAuditEntry: jest.fn(async (input: Record<string, unknown>) => {
    capturedLogInput = input
  }),
}

function makeReq(overrides: Partial<{
  method: string
  path: string
  ip: string
  headers: Record<string, string>
  body: Record<string, unknown>
  auth_context: { actor_id: string }
}> = {}): MedusaRequest {
  return {
    method: overrides.method ?? "POST",
    path: overrides.path ?? "/admin/vendors",
    ip: overrides.ip ?? "127.0.0.1",
    headers: overrides.headers ?? { "user-agent": "test-agent" },
    body: overrides.body ?? {},
    auth_context: overrides.auth_context ?? { actor_id: "user_01" },
    scope: {
      resolve: (mod: string) => {
        if (mod === "uam") return mockUamService
        return {
          retrieveVendor: async () => ({ id: "vendor_01", name: "Old Name", status: "active" }),
          retrievePurchaseOrder: async () => ({ id: "po_01", status: "draft" }),
          retrieveContract: async () => ({ id: "contract_01", status: "draft" }),
        }
      },
    },
  } as unknown as MedusaRequest
}

function makeRes(): MedusaResponse {
  return {
    statusCode: 200,
    json(body: unknown) {
      return this
    },
  } as unknown as MedusaResponse
}

beforeEach(() => {
  capturedLogInput = null
  mockUamService.logAuditEntry.mockClear()
})

// ── Tests ─────────────────────────────────────────────────────────────────

describe("auditMiddleware", () => {
  it("skips GET requests", () => {
    const req = makeReq({ method: "GET" })
    const res = makeRes()
    const next = jest.fn()

    auditMiddleware(req, res, next)

    expect(next).toHaveBeenCalledTimes(1)
  })

  it("skips unrecognized paths", () => {
    const req = makeReq({ path: "/admin/unknown-entity" })
    const res = makeRes()
    const next = jest.fn()

    auditMiddleware(req, res, next)

    expect(next).toHaveBeenCalledTimes(1)
  })

  it("intercepts POST and logs a create entry", async () => {
    const req = makeReq({
      method: "POST",
      path: "/admin/vendors",
      body: { name: "New Vendor" },
    })
    const res = makeRes()
    res.statusCode = 201
    const next = jest.fn()

    auditMiddleware(req, res, next)

    await new Promise((r) => setTimeout(r, 50))

    res.json({ vendor: { id: "vendor_new", name: "New Vendor", status: "active" } })

    await new Promise((r) => setTimeout(r, 50))

    expect(mockUamService.logAuditEntry).toHaveBeenCalledTimes(1)
    expect(capturedLogInput).toMatchObject({
      user_id: "user_01",
      action: "POST /admin/vendors",
      http_method: "POST",
      entity_type: "vendor",
      entity_id: "vendor_new",
      response_status: 201,
    })
    // request_body should be sanitized
    expect(capturedLogInput!.request_body).toMatchObject({ name: "New Vendor" })
  })

  // ── D.5 — better-auth revoke events ──
  it("audits a ban as auth_user with the correct id + reason (not 'users')", async () => {
    const req = makeReq({
      method: "POST",
      path: "/admin/auth/users/authid_42/ban",
      body: { banReason: "Policy violation", banExpiresIn: 3600 },
    })
    const res = makeRes()
    const next = jest.fn()

    auditMiddleware(req, res, next)
    await new Promise((r) => setTimeout(r, 50))
    res.json({ user: { id: "authid_42", banned: true } })
    await new Promise((r) => setTimeout(r, 50))

    expect(mockUamService.logAuditEntry).toHaveBeenCalledTimes(1)
    expect(capturedLogInput).toMatchObject({
      user_id: "user_01",
      action: "POST /admin/auth/users/authid_42/ban",
      entity_type: "auth_user",
      entity_id: "authid_42", // NOT the literal "users" segment
    })
    expect(capturedLogInput!.request_body).toMatchObject({
      banReason: "Policy violation",
    })
  })

  it("audits a user session-revoke as auth_user with the user id", async () => {
    const req = makeReq({
      method: "POST",
      path: "/admin/auth/users/authid_7/sessions/revoke",
      body: {},
    })
    const res = makeRes()
    const next = jest.fn()

    auditMiddleware(req, res, next)
    await new Promise((r) => setTimeout(r, 50))
    res.json({ success: true })
    await new Promise((r) => setTimeout(r, 50))

    expect(capturedLogInput).toMatchObject({
      entity_type: "auth_user",
      entity_id: "authid_7",
    })
  })

  it("intercepts PUT and logs an update entry with changes diff", async () => {
    const req = makeReq({
      method: "PUT",
      path: "/admin/vendors/vendor_01",
      body: { name: "Updated Name" },
    })
    const res = makeRes()
    res.statusCode = 200
    const next = jest.fn()

    auditMiddleware(req, res, next)

    await new Promise((r) => setTimeout(r, 50))

    res.json({ vendor: { id: "vendor_01", name: "Updated Name", status: "active" } })

    await new Promise((r) => setTimeout(r, 50))

    expect(mockUamService.logAuditEntry).toHaveBeenCalledTimes(1)
    expect(capturedLogInput).toMatchObject({
      user_id: "user_01",
      action: "PUT /admin/vendors/vendor_01",
      http_method: "PUT",
      entity_type: "vendor",
      entity_id: "vendor_01",
      response_status: 200,
    })
    // Changes should show the diff
    expect(capturedLogInput!.changes).toMatchObject({
      name: { from: "Old Name", to: "Updated Name" },
    })
  })

  it("intercepts DELETE and logs with entity info", async () => {
    const req = makeReq({
      method: "DELETE",
      path: "/admin/vendors/vendor_01",
    })
    const res = makeRes()
    res.statusCode = 204
    const next = jest.fn()

    auditMiddleware(req, res, next)

    await new Promise((r) => setTimeout(r, 50))

    res.json({ id: "vendor_01", deleted: true })

    await new Promise((r) => setTimeout(r, 50))

    expect(mockUamService.logAuditEntry).toHaveBeenCalledTimes(1)
    expect(capturedLogInput).toMatchObject({
      user_id: "user_01",
      action: "DELETE /admin/vendors/vendor_01",
      http_method: "DELETE",
      entity_type: "vendor",
      entity_id: "vendor_01",
      response_status: 204,
    })
  })

  it("captures IP address, user-agent, and duration_ms", async () => {
    const req = makeReq({
      method: "POST",
      path: "/admin/vendors",
      ip: "10.0.0.5",
      headers: { "user-agent": "Mozilla/5.0" },
    })
    const res = makeRes()
    const next = jest.fn()

    auditMiddleware(req, res, next)

    await new Promise((r) => setTimeout(r, 50))

    res.json({ vendor: { id: "v_new", name: "Test" } })

    await new Promise((r) => setTimeout(r, 50))

    expect(capturedLogInput).toMatchObject({
      ip_address: "10.0.0.5",
      user_agent: "Mozilla/5.0",
      action: "POST /admin/vendors",
      http_method: "POST",
    })
    expect(typeof capturedLogInput!.duration_ms).toBe("number")
    expect(capturedLogInput!.duration_ms).toBeGreaterThanOrEqual(0)
  })

  it("sanitizes password fields from request_body", async () => {
    const req = makeReq({
      method: "POST",
      path: "/admin/vendors",
      body: { name: "Corp", password: "secret123", api_key: "key_abc" },
    })
    const res = makeRes()
    const next = jest.fn()

    auditMiddleware(req, res, next)

    await new Promise((r) => setTimeout(r, 50))

    res.json({ vendor: { id: "v2", name: "Corp" } })

    await new Promise((r) => setTimeout(r, 50))

    expect(capturedLogInput!.request_body).toMatchObject({
      name: "Corp",
      password: "[REDACTED]",
      api_key: "[REDACTED]",
    })
  })
})
