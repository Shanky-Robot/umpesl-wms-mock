import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
/**
 * Unit tests — Document Vault permission model.
 *
 * Covers the three coupled layers of the document-specific permission set
 * (read / create / update / delete / share / public_link):
 *   1. Permission matrix (src/admin/config/module-actions.ts) — the settable
 *      actions surfaced to the role UI.
 *   2. Cerbos policy (../policy) — the owner-scoped rules that enforce each
 *      granted matrix permission for a personal-vault "user".
 *   3. Share route handler (../../../api/admin/documents/[id]/shares/route) —
 *      the extra `public_link` gate applied to link-type shares.
 *
 * `download` is intentionally NOT a role-level permission: it has no
 * enforcement seam (files are served via storage URLs) and download-vs-view is
 * controlled per-share (see `sharePermissionToActions` in document-sharing
 * spec). These tests assert it is absent.
 */

import { getModuleDef } from "../../../admin/config/module-actions"
import { documentPolicy } from "../policy"

// ─── 1. Permission matrix ───────────────────────────────────────────────────

describe("Document permission matrix (module-actions)", () => {
  const doc = getModuleDef("document")

  it("defines the document module", () => {
    expect(doc).toBeDefined()
  })

  it("exposes exactly the seven document-specific actions", () => {
    const ids = (doc?.actions ?? []).map((a) => a.id)
    expect(ids).toEqual([
      "read",
      "create",
      "update",
      "delete",
      "share",
      "public_link",
      "read_all",
    ])
  })

  it("does NOT expose a standalone `download` permission", () => {
    const ids = (doc?.actions ?? []).map((a) => a.id)
    expect(ids).not.toContain("download")
  })

  it("labels `public_link` clearly and flags it as leaving the org boundary", () => {
    const pub = doc?.actions.find((a) => a.id === "public_link")
    expect(pub?.label).toBe("Public Link")
    expect(pub?.description.toLowerCase()).toContain("public")
  })
})

// ─── 2. Cerbos policy — owner-scoped rules ──────────────────────────────────

/** The parts of a Cerbos rule these tests read. */
interface PolicyRule {
  name?: string
  effect: string
  actions: string[]
  roles?: string[]
  condition: { match: { expr: string } }
}

describe("Document Cerbos policy — personal-vault rules", () => {
  const rules = documentPolicy.rules as unknown as PolicyRule[]
  const byName = (name: string): PolicyRule => {
    const rule = rules.find((r) => r.name === name)
    if (!rule) {
      throw new Error(`no document policy rule named ${name}`)
    }
    return rule
  }

  it.each([
    ["user_create_own", "create"],
    ["user_read_own", "read"],
    ["user_update_own", "update"],
    ["user_delete_own", "delete"],
    ["user_share_own", "share"],
    ["user_public_link_own", "public_link"],
  ])("has owner-scoped ALLOW rule %s for action %s", (name, action) => {
    const rule = byName(name)
    expect(rule).toBeDefined()
    expect(rule.effect).toBe("EFFECT_ALLOW")
    expect(rule.roles).toContain("user")
    expect(rule.actions).toContain(action)
  })

  it("lets a reader of the attached record read the document (D1), only with document:read", () => {
    const rule = byName("user_read_via_attached_entity")
    expect(rule.effect).toBe("EFFECT_ALLOW")
    expect(rule.actions).toEqual(["read", "download"])
    const expr: string = rule.condition.match.expr
    expect(expr).toContain("P.attr.custom_permissions.document.read == true")
    expect(expr).toContain("R.attr.readable_via_entity == true")
  })

  it("lets a read_all holder read every document, read-only (D2)", () => {
    const rule = byName("user_read_all")
    expect(rule.effect).toBe("EFFECT_ALLOW")
    expect(rule.actions).toEqual(["read", "list", "download"])
    expect(rule.condition.match.expr).toContain(
      "P.attr.custom_permissions.document.read_all == true"
    )
  })

  it("keeps the restricted DENY after every ALLOW it must cap", () => {
    const names = rules.map((r) => r.name)
    expect(names.indexOf("restricted_owner_shares_super_admin_only")).toBe(
      names.length - 1,
    )
  })

  it.each([["user_share_own", "share"], ["user_public_link_own", "public_link"]])(
    "%s gates on the granted matrix permission AND ownership",
    (name, action) => {
      const expr: string = byName(name).condition.match.expr
      // granted(action): custom_permissions.document.<action> == true
      expect(expr).toContain(`P.attr.custom_permissions.document.${action} == true`)
      // ownership: created_by == P.id (collection check `R.id == "*"` is allowed
      // through and scoped in middleware)
      expect(expr).toContain("R.attr.created_by == P.id")
    },
  )
})

// ─── 3. Behavioral simulation of the granted() + ownership gate ─────────────
// Mirrors the CEL semantics of the personal-vault rules (the policy strings are
// not executable here), the same approach as rbac-acceptance.unit.spec.ts.

type Principal = { id: string; custom_permissions: Record<string, Record<string, boolean>> }
type Resource = { id: string; created_by?: string }

function ownerScopedAllows(
  principal: Principal,
  action: string,
  resource: Resource,
): boolean {
  const granted = principal.custom_permissions?.document?.[action] === true
  const ownsOrCollection =
    resource.id === "*" || resource.created_by === principal.id
  return granted && ownsOrCollection
}

describe("public_link / share enforcement semantics", () => {
  const owner: Principal = {
    id: "user_1",
    custom_permissions: { document: { share: true, public_link: true } },
  }
  const sharerOnly: Principal = {
    id: "user_2",
    custom_permissions: { document: { share: true } },
  }
  const ownDoc: Resource = { id: "doc_1", created_by: "user_1" }
  const othersDoc: Resource = { id: "doc_9", created_by: "user_99" }

  it("owner with public_link granted can create a public link on their own doc", () => {
    expect(ownerScopedAllows(owner, "public_link", ownDoc)).toBe(true)
  })

  it("public_link is denied without the grant, even for the owner", () => {
    expect(ownerScopedAllows(sharerOnly, "public_link", { id: "doc_2", created_by: "user_2" })).toBe(false)
  })

  it("share/public_link are denied on a document the principal does not own", () => {
    expect(ownerScopedAllows(owner, "share", othersDoc)).toBe(false)
    expect(ownerScopedAllows(owner, "public_link", othersDoc)).toBe(false)
  })
})

// ─── 4. Share route handler — public_link gate on link shares ───────────────

describe("POST /admin/documents/:id/shares — public_link gate", () => {
  // Lazy import so a failure to resolve the route's deps surfaces clearly.
  let POST: (req: AuthenticatedMedusaRequest, res: MedusaResponse) => Promise<void>
  let DMS_MODULE: string, UAM_MODULE: string

  beforeAll(async () => {
    ;({ POST } = await import("../../../api/admin/documents/[id]/shares/route.js"))
    ;({ DOCUMENT_VAULT_MODULE: DMS_MODULE } = await import("@cortex/document-vault"))
    ;({ UAM_MODULE } = await import("@cortex/uam"))
  })

  function makeReqRes(
    permissions: Record<string, Record<string, boolean>>,
    sensitivity = "internal",
  ) {
    const dms = {
      retrieveDocument: jest
        .fn()
        .mockResolvedValue({ id: "doc_1", is_deleted: false, sensitivity }),
      createShareLink: jest.fn().mockResolvedValue({ id: "share_1", token: "tok" }),
      shareDocument: jest.fn(),
    }
    const uam = { getUserPermissions: jest.fn().mockResolvedValue(permissions) }
    const req = {
      params: { id: "doc_1" },
      body: { share_type: "link", permission: "view" },
      auth_context: { actor_id: "user_1" },
      scope: { resolve: (key: unknown) => (key === UAM_MODULE ? uam : dms) },
    } as unknown as AuthenticatedMedusaRequest
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    } as unknown as MedusaResponse
    return { req, res, dms, uam }
  }

  it("returns 403 and does not create a link when public_link is not granted", async () => {
    const { req, res, dms } = makeReqRes({ document: { share: true } })
    await POST(req, res)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(dms.createShareLink).not.toHaveBeenCalled()
  })

  it("creates the link (201) when public_link is granted", async () => {
    const { req, res, dms } = makeReqRes({ document: { share: true, public_link: true } })
    await POST(req, res)
    expect(dms.createShareLink).toHaveBeenCalledTimes(1)
    expect(res.status).toHaveBeenCalledWith(201)
  })

  it.each(["confidential", "restricted"])(
    "refuses a public link on a %s document, even with the grant (D3)",
    async (sensitivity) => {
      const { req, res, dms } = makeReqRes(
        { document: { share: true, public_link: true } },
        sensitivity,
      )
      await POST(req, res)
      expect(res.status).toHaveBeenCalledWith(403)
      expect(dms.createShareLink).not.toHaveBeenCalled()
    },
  )
})
