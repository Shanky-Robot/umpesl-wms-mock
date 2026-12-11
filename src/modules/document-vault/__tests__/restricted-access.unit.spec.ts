/**
 * Document-access D3 — restricted = owner + explicit shares + super_admin.
 *
 * Pins both copies of the rule: the Cerbos DENY rule (single-document checks)
 * and `isRestrictedVisibleTo` (list filtering). The CEL itself is verified
 * against a live Cerbos PDP in the PR's testing notes.
 */
import { documentPolicy } from "../policy"
import {
  RESTRICTED_CAPPED_ACTIONS,
  allowsPublicLink,
  isRestrictedVisibleTo,
  restrictedDocumentDenyRule,
} from "../restricted-access"

const owner = { id: "u_owner", roles: ["user"], department: "legal" }
const stranger = { id: "u_x", roles: ["user", "document_manager"], department: "ops" }

const restricted = {
  sensitivity: "restricted",
  created_by: "u_owner",
  shared_with_users: [] as string[],
  shared_with_roles: [] as string[],
  shared_with_departments: [] as string[],
}

describe("isRestrictedVisibleTo", () => {
  it("leaves non-restricted documents to the other rules", () => {
    expect(
      isRestrictedVisibleTo({ ...restricted, sensitivity: "confidential" }, stranger),
    ).toBe(true)
  })

  it("hides a restricted document from a non-entitled user, even a document_manager", () => {
    expect(isRestrictedVisibleTo(restricted, stranger)).toBe(false)
  })

  it("shows it to the owner and to super_admin", () => {
    expect(isRestrictedVisibleTo(restricted, owner)).toBe(true)
    expect(
      isRestrictedVisibleTo(restricted, { id: "u_sa", roles: ["super_admin"] }),
    ).toBe(true)
  })

  it("shows it to an explicit user, role or department share", () => {
    expect(
      isRestrictedVisibleTo({ ...restricted, shared_with_users: ["u_x"] }, stranger),
    ).toBe(true)
    expect(
      isRestrictedVisibleTo(
        { ...restricted, shared_with_roles: ["document_manager"] },
        stranger,
      ),
    ).toBe(true)
    expect(
      isRestrictedVisibleTo({ ...restricted, shared_with_departments: ["ops"] }, stranger),
    ).toBe(true)
  })

  it("does not treat a missing department as matching a department share", () => {
    expect(
      isRestrictedVisibleTo(
        { ...restricted, shared_with_departments: ["ops"] },
        { id: "u_y", roles: ["user"] },
      ),
    ).toBe(false)
  })
})

describe("restrictedDocumentDenyRule", () => {
  it("is a DENY for every role, so it caps every ALLOW", () => {
    expect(restrictedDocumentDenyRule.effect).toBe("EFFECT_DENY")
    expect(restrictedDocumentDenyRule.roles).toEqual(["*"])
  })

  it("caps reading, downloading, changing and sharing", () => {
    expect(restrictedDocumentDenyRule.actions).toEqual(RESTRICTED_CAPPED_ACTIONS)
    for (const action of ["read", "download", "update", "delete", "share"]) {
      expect(restrictedDocumentDenyRule.actions).toContain(action)
    }
  })

  it("exempts exactly owner, user/role/department shares and super_admin", () => {
    const expr = restrictedDocumentDenyRule.condition.match.expr
    expect(expr).toContain('R.attr.sensitivity == "restricted"')
    expect(expr).toContain('!("super_admin" in P.roles)')
    expect(expr).toContain("R.attr.created_by == P.id")
    expect(expr).toContain("P.id in R.attr.shared_with_users")
    expect(expr).toContain("R.attr.shared_with_roles.exists(r, r in P.roles)")
    expect(expr).toContain("P.attr.department in R.attr.shared_with_departments")
  })

  it("is part of the seeded document policy", () => {
    const rules = documentPolicy.rules as Array<{ name?: string }>
    expect(rules.map((r) => r.name)).toContain(restrictedDocumentDenyRule.name)
  })
})

describe("allowsPublicLink", () => {
  it("refuses public links on confidential and restricted documents", () => {
    expect(allowsPublicLink("confidential")).toBe(false)
    expect(allowsPublicLink("restricted")).toBe(false)
  })

  it("allows them on public and internal documents", () => {
    expect(allowsPublicLink("public")).toBe(true)
    expect(allowsPublicLink("internal")).toBe(true)
    expect(allowsPublicLink(undefined)).toBe(true)
  })
})
