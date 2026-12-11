/**
 * Unit tests — Document Vault sharing & authorization logic (F3.2)
 * Spec ref: F3.2 §4.4 (authz attribute shape), §6.1 (service methods),
 *           §9 (validation), §15.1 (unit tests)
 *
 * These cover the PURE logic that must be identical wherever it runs:
 *   - aggregation of active shares into Cerbos resource attributes
 *   - share-activeness (soft-delete + expiry) rules
 *   - permission-tier → action mapping ("tiered write", confirmed 2026-06-11)
 *   - effective (most-permissive) share permission for a principal
 *   - public share-token access evaluation (expiry / password / login)
 *
 * TDD: these import from `../sharing`, which does not exist yet — the suite
 * MUST fail until the helpers are implemented (the logic lives in
 * @cortex/document-vault and is re-exported here as the portable surface).
 */

import {
  computeAuthzAttributes,
  isShareActive,
  sharePermissionToActions,
  effectiveSharePermission,
  evaluateShareToken,
  type ShareRow,
  type DocumentRow,
} from "../sharing"

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const NOW = new Date("2026-06-11T12:00:00Z")
const PAST = new Date("2026-06-01T00:00:00Z")
const FUTURE = new Date("2026-12-31T00:00:00Z")

function share(overrides: Record<string, unknown> = {}): ShareRow {
  return {
    id: "dshr_1",
    document_id: "doc_1",
    folder_id: null,
    share_type: "user",
    shared_with_user_id: null,
    shared_with_role: null,
    shared_with_department: null,
    shared_with_email: null,
    share_token: null,
    share_url: null,
    permission: "view",
    expires_at: null,
    password_hash: null,
    require_login: false,
    allow_download: true,
    access_count: 0,
    last_accessed_at: null,
    deleted_at: null,
    created_by: "usr_owner",
    ...overrides,
  } as ShareRow
}

const baseDoc: DocumentRow = {
  id: "doc_1",
  created_by: "usr_owner",
  department: "Procurement",
  sensitivity: "confidential",
}

// ─── isShareActive ─────────────────────────────────────────────────────────────

describe("isShareActive", () => {
  it("is active when not deleted and no expiry", () => {
    expect(isShareActive(share(), NOW)).toBe(true)
  })
  it("is active when expiry is in the future", () => {
    expect(isShareActive(share({ expires_at: FUTURE }), NOW)).toBe(true)
  })
  it("is inactive when expiry has passed", () => {
    expect(isShareActive(share({ expires_at: PAST }), NOW)).toBe(false)
  })
  it("is inactive when soft-deleted", () => {
    expect(isShareActive(share({ deleted_at: PAST }), NOW)).toBe(false)
  })
})

// ─── computeAuthzAttributes ────────────────────────────────────────────────────

describe("computeAuthzAttributes", () => {
  it("returns is_shared=false and empty arrays with no shares", () => {
    const attrs = computeAuthzAttributes(baseDoc, [], NOW)
    expect(attrs.is_shared).toBe(false)
    expect(attrs.shared_with_users).toEqual([])
    expect(attrs.shared_with_roles).toEqual([])
    expect(attrs.shared_with_departments).toEqual([])
  })

  it("passes the document sensitivity through (defaulting to internal when absent)", () => {
    expect(computeAuthzAttributes(baseDoc, [], NOW).sensitivity).toBe("confidential")
    expect(
      computeAuthzAttributes({ ...baseDoc, sensitivity: undefined }, [], NOW).sensitivity
    ).toBe("internal")
  })

  it("aggregates active user / role / department shares into the right buckets", () => {
    const attrs = computeAuthzAttributes(baseDoc, [
      share({ id: "a", share_type: "user", shared_with_user_id: "usr_2" }),
      share({ id: "b", share_type: "role", shared_with_role: "department_head" }),
      share({ id: "c", share_type: "department", shared_with_department: "Finance" }),
    ], NOW)
    expect(attrs.is_shared).toBe(true)
    expect(attrs.shared_with_users).toEqual(["usr_2"])
    expect(attrs.shared_with_roles).toEqual(["department_head"])
    expect(attrs.shared_with_departments).toEqual(["Finance"])
  })

  it("excludes expired and revoked shares from the aggregation", () => {
    const attrs = computeAuthzAttributes(baseDoc, [
      share({ id: "a", shared_with_user_id: "usr_active" }),
      share({ id: "b", shared_with_user_id: "usr_expired", expires_at: PAST }),
      share({ id: "c", shared_with_user_id: "usr_revoked", deleted_at: PAST }),
    ], NOW)
    expect(attrs.shared_with_users).toEqual(["usr_active"])
  })

  it("is_shared reflects only active shares (false when all are expired/revoked)", () => {
    const attrs = computeAuthzAttributes(baseDoc, [
      share({ id: "b", shared_with_user_id: "u", expires_at: PAST }),
      share({ id: "c", shared_with_user_id: "v", deleted_at: PAST }),
    ], NOW)
    expect(attrs.is_shared).toBe(false)
  })

  it("does not surface link/email shares as user/role/department grants", () => {
    const attrs = computeAuthzAttributes(baseDoc, [
      share({ id: "l", share_type: "link", share_token: "tok" }),
      share({ id: "e", share_type: "email", shared_with_email: "x@y.z" }),
    ], NOW)
    expect(attrs.shared_with_users).toEqual([])
    expect(attrs.shared_with_roles).toEqual([])
    expect(attrs.shared_with_departments).toEqual([])
    // a link share still counts the document as shared
    expect(attrs.is_shared).toBe(true)
  })
})

// ─── sharePermissionToActions (tiered write) ───────────────────────────────────

describe("sharePermissionToActions", () => {
  it("view grants read only (distinct from download)", () => {
    expect(new Set(sharePermissionToActions("view"))).toEqual(new Set(["read"]))
  })
  it("download grants read + download", () => {
    expect(new Set(sharePermissionToActions("download"))).toEqual(new Set(["read", "download"]))
  })
  it("edit additionally grants update", () => {
    expect(new Set(sharePermissionToActions("edit"))).toEqual(
      new Set(["read", "download", "update"])
    )
  })
  it("full additionally grants delete", () => {
    expect(new Set(sharePermissionToActions("full"))).toEqual(
      new Set(["read", "download", "update", "delete"])
    )
  })
})

// ─── effectiveSharePermission (most permissive wins) ───────────────────────────

describe("effectiveSharePermission", () => {
  it("returns the most permissive applicable grant (EC-11)", () => {
    expect(effectiveSharePermission(["view", "edit", "download"])).toBe("edit")
    expect(effectiveSharePermission(["view", "full"])).toBe("full")
    expect(effectiveSharePermission(["download"])).toBe("download")
  })
  it("returns null when there are no grants", () => {
    expect(effectiveSharePermission([])).toBeNull()
  })
})

// ─── evaluateShareToken (public link) ──────────────────────────────────────────

describe("evaluateShareToken", () => {
  it("resolves OK for an active, password-less, public link", () => {
    const result = evaluateShareToken(
      share({ share_type: "link", share_token: "tok", permission: "view" }),
      { isLoggedIn: false, now: NOW }
    )
    expect(result.status).toBe("ok")
  })

  it("returns expired (410) when the link is past expiry (EC-03)", () => {
    const result = evaluateShareToken(
      share({ share_type: "link", share_token: "tok", expires_at: PAST }),
      { isLoggedIn: false, now: NOW }
    )
    expect(result.status).toBe("expired")
  })

  it("returns not_found for a revoked link (EC-12)", () => {
    const result = evaluateShareToken(
      share({ share_type: "link", share_token: "tok", deleted_at: PAST }),
      { isLoggedIn: false, now: NOW }
    )
    expect(result.status).toBe("not_found")
  })

  it("returns forbidden when a password is required but missing/wrong (EC-05)", () => {
    const protectedLink = share({
      share_type: "link",
      share_token: "tok",
      password_hash: "hash-of-secret",
    })
    expect(
      evaluateShareToken(protectedLink, { isLoggedIn: false, now: NOW }).status
    ).toBe("forbidden")
    expect(
      evaluateShareToken(protectedLink, {
        password: "wrong",
        verifyPassword: () => false,
        isLoggedIn: false,
        now: NOW,
      }).status
    ).toBe("forbidden")
  })

  it("resolves OK when the correct password is supplied", () => {
    const result = evaluateShareToken(
      share({ share_type: "link", share_token: "tok", password_hash: "hash" }),
      { password: "secret", verifyPassword: () => true, isLoggedIn: false, now: NOW }
    )
    expect(result.status).toBe("ok")
  })

  it("requires login when require_login is set and the visitor is anonymous (EC-06)", () => {
    const result = evaluateShareToken(
      share({ share_type: "link", share_token: "tok", require_login: true }),
      { isLoggedIn: false, now: NOW }
    )
    expect(result.status).toBe("login_required")
  })

  it("resolves OK for a login-required link when the visitor is authenticated", () => {
    const result = evaluateShareToken(
      share({ share_type: "link", share_token: "tok", require_login: true }),
      { isLoggedIn: true, now: NOW }
    )
    expect(result.status).toBe("ok")
  })
})
