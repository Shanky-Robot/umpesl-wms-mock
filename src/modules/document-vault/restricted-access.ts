/**
 * Restricted documents — who may open them (document-access decision D3).
 *
 * A `restricted` document is visible ONLY to:
 *   - its owner (`created_by`),
 *   - principals it is explicitly shared with — by user, by role, or by
 *     department (a department share is an explicit choice by the owner),
 *   - `super_admin`.
 *
 * Nothing else opens it: not the same-department rule, not the
 * document_manager / department_head / admin roles, not entity-attachment
 * inheritance (D1), not `document.read_all` (D2). That is enforced as a Cerbos
 * DENY rule, which beats every ALLOW, so any access rule added later is capped
 * by it automatically.
 *
 * Public links leave the organisation boundary, so they are refused on
 * `confidential` and `restricted` documents for everyone, owner included.
 *
 * The same rule exists twice: as CEL for single-document checks, and as
 * `isRestrictedVisibleTo` for list responses (Cerbos cannot filter a list).
 * Keep them in step — the unit tests pin both.
 */

/** Every document sensitivity, least to most sensitive. */
export const DOCUMENT_SENSITIVITIES = [
  "public",
  "internal",
  "confidential",
  "restricted",
] as const

/** Sensitivity that limits a document to owner + explicit shares + super_admin. */
export const RESTRICTED = "restricted"

/** Sensitivities on which no public share link may be created. */
export const NO_PUBLIC_LINK_SENSITIVITIES: readonly string[] = [
  "confidential",
  RESTRICTED,
]

/** Actions the restricted rule caps (everything that reads or changes it). */
export const RESTRICTED_CAPPED_ACTIONS = [
  "read",
  "download",
  "update",
  "delete",
  "share",
  "public_link",
]

/**
 * CEL: the caller is NOT entitled to a restricted document. Each `has()`
 * guard keeps a missing attribute from erroring (an erroring condition counts
 * as false, which for a deny rule would mean "allow").
 */
const NOT_ENTITLED_EXPR = [
  `has(R.attr.sensitivity) && R.attr.sensitivity == "${RESTRICTED}"`,
  `!("super_admin" in P.roles)`,
  `!(has(R.attr.created_by) && R.attr.created_by == P.id)`,
  `!(has(R.attr.shared_with_users) && P.id in R.attr.shared_with_users)`,
  `!(has(R.attr.shared_with_roles) && R.attr.shared_with_roles.exists(r, r in P.roles))`,
  `!(has(R.attr.shared_with_departments) && has(P.attr.department) && P.attr.department in R.attr.shared_with_departments)`,
].join(" && ")

/** Cerbos rule: deny a restricted document to everyone not entitled to it. */
export const restrictedDocumentDenyRule = {
  name: "restricted_owner_shares_super_admin_only",
  actions: RESTRICTED_CAPPED_ACTIONS,
  effect: "EFFECT_DENY" as const,
  roles: ["*"],
  condition: { match: { expr: NOT_ENTITLED_EXPR } },
}

/** The share lists a document's restricted check reads. */
export interface RestrictedShareAttributes {
  sensitivity?: string | null
  created_by?: string | null
  shared_with_users?: string[]
  shared_with_roles?: string[]
  shared_with_departments?: string[]
}

/** The caller, as the restricted check sees them. */
export interface RestrictedPrincipal {
  id: string
  roles: string[]
  department?: string | null
}

/**
 * True unless the document is restricted and the caller is not its owner,
 * not named in an active share, and not super_admin. Mirrors the CEL above.
 */
export function isRestrictedVisibleTo(
  doc: RestrictedShareAttributes,
  principal: RestrictedPrincipal,
): boolean {
  if (doc.sensitivity !== RESTRICTED) {
    return true
  }
  if (principal.roles.includes("super_admin")) {
    return true
  }
  if (doc.created_by && doc.created_by === principal.id) {
    return true
  }
  if (doc.shared_with_users?.includes(principal.id)) {
    return true
  }
  if (doc.shared_with_roles?.some((r) => principal.roles.includes(r))) {
    return true
  }
  return Boolean(
    principal.department &&
      doc.shared_with_departments?.includes(principal.department),
  )
}

/** True when a public share link may be created on a document of this sensitivity. */
export function allowsPublicLink(sensitivity: string | null | undefined): boolean {
  return !NO_PUBLIC_LINK_SENSITIVITIES.includes(sensitivity ?? "")
}
