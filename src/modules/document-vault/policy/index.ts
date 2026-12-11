/**
 * Document Vault Module — Authorization Policy (cortex-base override)
 *
 * The default Document Vault policy ships from the fork module
 * (`@cortex/document-vault`): super_admin + named-role access plus the `*`
 * wildcard rules for shared + same-department documents.
 *
 * cortex-base runs a **permission-gated, owner-scoped personal vault**: a user
 * gets a vault only when their role is granted `document` access via the
 * permission matrix (surfaced to Cerbos as
 * `P.attr.custom_permissions.document.<action>`). Once granted, they can create
 * their own documents/folders and read/update/delete only the ones they own
 * (`created_by == P.id`) — never anyone else's. So we spread the portable module
 * default and append matrix-gated, owner-scoped `"user"` rules.
 *
 * Notes on the CEL expressions:
 *   - Every rule first requires the granted matrix permission for the action.
 *   - `read`/`list`: the collection check arrives as `R.id == "*"` (no owner
 *     attr) — allowed when granted, but the list itself is filtered to the
 *     caller's own rows by the scope middleware (`api/document-vault-scope`).
 *     Single-document reads additionally require ownership.
 *   - `update`/`delete`: documents arrive with `R.attr.created_by` (enriched by
 *     the authz middleware) → ownership enforced. Folder operations carry no
 *     owner attr (`!has(...)` → ownership enforced instead by the scope
 *     middleware's rename/delete guard).
 *
 * Folder routes must run the SAME authz path as documents
 * (`cortexAuthorizationMiddleware`) so this policy + `custom_permissions` apply
 * to them too — see `api/middlewares.ts`.
 *
 * Run `pnpm cerbos:seed` (or `npx medusa exec src/scripts/seed-cerbos-policies.ts`)
 * after any change here to push updates to the Cerbos DB.
 */

import { documentVaultPolicy } from "@cortex/document-vault"
import type { IModulePolicy } from "@cortex/authz"

import { restrictedDocumentDenyRule } from "../restricted-access"

// Granted the `document:<action>` matrix permission?
const granted = (action: string) =>
  "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.document) && " +
  `P.attr.custom_permissions.document.${action} == true`

const personalVaultRules = [
  // Create own documents + folders — requires the granted create permission.
  {
    name: "user_create_own",
    actions: ["create"],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: { match: { expr: granted("create") } },
  },
  // List passes (route-scoped to own); single-doc read requires ownership.
  {
    name: "user_read_own",
    actions: ["read", "list"],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: {
      match: {
        expr: `(${granted("read")}) && (R.id == "*" || (has(R.attr.created_by) && R.attr.created_by == P.id))`,
      },
    },
  },
  // Update/delete: documents arrive with a real id + enriched `created_by`, so
  // they require ownership. Folders arrive as the collection check (`R.id ==
  // "*"`, no owner attr) and are ownership-guarded in middleware instead. Using
  // `R.id == "*"` (rather than `!has(created_by)`) avoids failing OPEN if a
  // document's attribute enrichment ever errors out.
  {
    name: "user_update_own",
    actions: ["update"],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: {
      match: {
        expr: `(${granted("update")}) && (R.id == "*" || (has(R.attr.created_by) && R.attr.created_by == P.id))`,
      },
    },
  },
  {
    name: "user_delete_own",
    actions: ["delete"],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: {
      match: {
        expr: `(${granted("delete")}) && (R.id == "*" || (has(R.attr.created_by) && R.attr.created_by == P.id))`,
      },
    },
  },
  // D1: an attachment inherits READ from its business record — whoever can
  // read the purchase order / vendor / contract / indent / GRN a document is
  // attached to can open and download it. `readable_via_entity` is computed by
  // the authz middleware (a Cerbos check on each linked record) for GETs only.
  // The restricted DENY rule below still wins for restricted documents.
  {
    name: "user_read_via_attached_entity",
    actions: ["read", "download"],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: {
      match: {
        expr: `(${granted("read")}) && has(R.attr.readable_via_entity) && R.attr.readable_via_entity == true`,
      },
    },
  },
  // D2: `document.read_all` — read EVERY user's documents and folders, not just
  // the caller's own. Held by no role by default; the super admin grants it
  // (e.g. to compliance or audit). Read-only: writes stay owner-scoped. The
  // restricted DENY rule below still wins for restricted documents.
  {
    name: "user_read_all",
    actions: ["read", "list", "download"],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: { match: { expr: granted("read_all") } },
  },
  // Share own documents with users/roles/departments — requires the granted
  // `share` permission + ownership. The `/admin/documents/:id/shares`
  // POST/DELETE route maps to the "share" action (see getActionFromRequest).
  {
    name: "user_share_own",
    actions: ["share"],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: {
      match: {
        expr: `(${granted("share")}) && (R.id == "*" || (has(R.attr.created_by) && R.attr.created_by == P.id))`,
      },
    },
  },
  // Create public (token) share links on own documents. Public links leave the
  // org boundary, so they need a dedicated `public_link` grant on top of
  // `share`: the shares route runs an extra "public_link" check when
  // `share_type == "link"` (see api/admin/documents/[id]/shares/route.ts).
  {
    name: "user_public_link_own",
    actions: ["public_link"],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: {
      match: {
        expr: `(${granted("public_link")}) && (R.id == "*" || (has(R.attr.created_by) && R.attr.created_by == P.id))`,
      },
    },
  },
]

// The module default lets ANY authenticated user create documents
// (`{ actions: ["create"], roles: ["*"] }`, no condition). That makes the vault
// un-gated. Drop just that rule so creation requires the granted permission; the
// owner / sharing / same-department / named-role rules are kept as-is.
const baseRules = documentVaultPolicy.rules.filter((r) => {
  const anyRole = Array.isArray(r.roles) && r.roles.includes("*")
  const onlyCreate =
    Array.isArray(r.actions) &&
    r.actions.length === 1 &&
    r.actions[0] === "create"
  return !(anyRole && onlyCreate && !r.condition)
})

// D3: a restricted document is owner + explicit shares + super_admin only. A
// DENY beats every ALLOW above (same-department, document_manager/admin roles,
// and any inheritance rule added later), so it caps them all.
export const documentPolicy = {
  ...documentVaultPolicy,
  rules: [...baseRules, ...personalVaultRules, restrictedDocumentDenyRule],
} as unknown as IModulePolicy
