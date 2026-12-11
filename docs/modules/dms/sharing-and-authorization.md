# Document Vault — Sharing & Cerbos Authorization (F3.2)

This document covers how the Document Vault enforces access and how documents are
shared with users, roles, departments, and public links. It is the authoritative
reference for the F3.2 feature.

- **FRD / PRD / Spec:** `dev-docs/frd|prd|specs/F3.2-document-vault-sharing.*`
- **Module:** `@cortex/document-vault` (registered in `medusa-config.ts`, aliased `DMS_MODULE`)
- **Portable logic lives in the fork** (`cortex-core/packages/modules/document-vault`); cortex-base
  is thin glue (routes, middleware wiring, dashboard UI).

---

## 1. The model

Two things drive authorization:

1. **`document.sensitivity`** — `public | internal | confidential | restricted` (default `internal`).
   Drives the Cerbos **field** policy (which fields each role may see).
2. **`document_share`** rows — the source of truth for who a document is shared with. One row per
   grant:

   | share_type | target column | grants to |
   |---|---|---|
   | `user` | `shared_with_user_id` | that user id |
   | `role` | `shared_with_role` | holders of that **role name** |
   | `department` | `shared_with_department` | members of that department |
   | `link` | `share_token` / `share_url` | anyone with the token (subject to expiry/password/login) |
   | `email` | `shared_with_email` | recorded; delivery is out of scope (later FRD) |

   Each share carries a `permission`: `view | download | edit | full`, plus optional `expires_at`,
   `password_hash`, `require_login`, `allow_download`.

> **Role shares store the role NAME, not the id** — the Cerbos principal's roles
> (`request.principal.roles`) are names from `uam.getUserRoleNames`. The share dialog and API must
> send the role name as the target.

---

## 2. The keystone: `getDocumentAuthzAttributes`

The Cerbos resource policy decides on attributes that are **computed**, not stored on the row.
`DocumentVaultModuleService.getDocumentAuthzAttributes(documentId)` aggregates the active
(non-deleted, non-expired) `document_share` rows + the document into the single attribute object the
policy needs:

```ts
{
  is_shared, sensitivity,
  shared_with_users[], shared_with_roles[], shared_with_departments[],
  // write-tier buckets (edit/full → can_update; full → can_delete):
  shared_can_update_users[], shared_can_update_roles[], shared_can_update_departments[],
  shared_can_delete_users[], shared_can_delete_roles[], shared_can_delete_departments[],
}
```

This is the **single source of truth**. The API authorization middleware, the public link route,
and any workflow gate all call it, so policy intent and enforced behavior cannot drift.

> **Critical history:** before F3.2 the middleware did **not** supply these attributes, so every
> share rule and field-sensitivity rule silently evaluated to `false` — sharing was non-functional
> and field masking never engaged, with no error. The fix is the merge of
> `getDocumentAuthzAttributes` into the middleware's `document` resource-attribute loader
> (`src/api/middlewares.ts`).

---

## 3. The Cerbos policy (resource: `document`)

Rules (see `cortex-core/.../document-vault/src/policy/index.ts`):

- **super_admin** — all actions.
- **Owner** (`created_by == principal.id`) — read, download, update, delete, share.
- **Shared read/download** — allowed when the principal is in `shared_with_users`, holds a role in
  `shared_with_roles`, or is in `shared_with_departments`.
- **Shared update** — allowed when the principal is in any `shared_can_update_*` bucket (edit/full).
- **Shared delete** — allowed when the principal is in any `shared_can_delete_*` bucket (full).
- **Same-department read/download** — `department != '' && resource.department == principal.department`.
  (The non-empty guard prevents department-less documents from matching every department-less user.)
- **Managers / dept-heads / admin** — full CRUD + share.
- **All authenticated** — create.

Permission-tier mapping (CONFIRMED): `view → read`; `download → read + download`;
`edit → + update`; `full → + delete`.

Field policy (`field:document`) tiers by `document.sensitivity`: public/internal viewable by all
authenticated; confidential by managers/dept-heads/admin; restricted by admin; viewer/support get a
masked view of confidential/restricted. Restricted fields include `storage_url`, `storage_key`.

**After any policy change:** rebuild the fork dist, push, then `pnpm cerbos:seed`. Verify with
`select name from policy` against the Cerbos DB (the seeder's "0 policies" summary line is
inaccurate — ignore it).

---

## 4. API

All admin routes are gated by the existing Cerbos middleware. `getActionFromRequest` maps the share
sub-routes: `POST`/`DELETE` on `/shares` → action `share`; `GET` → `read`.

| Method | Path | Auth | Cerbos action |
|---|---|---|---|
| POST | `/admin/documents/:id/shares` | admin | `share` |
| GET | `/admin/documents/:id/shares` | admin | `read` |
| DELETE | `/admin/documents/:id/shares/:shareId` | admin | `share` |
| GET | `/shared/:token` | **public** | none (token-gated) |

### POST body
```jsonc
{
  "share_type": "user" | "role" | "department" | "link",
  "target_id": "usr_… | <role name> | <department>",   // omit for link
  "permission": "view" | "download" | "edit" | "full",  // default view
  "expires_at": "2026-07-01T00:00:00Z",                 // optional, must be future
  "password": "…", "require_login": false, "allow_download": true   // link only
}
```
Returns `201 { share }`. `password_hash` is never returned.

### Public link (`GET /shared/:token`)
The one deliberately un-Cerbos'd path — gated entirely by the token. It lives at the top level
(**not** `/store/*`, which requires a publishable API key). Outcomes:

| Condition | Status |
|---|---|
| OK | `200 { document: <safe fields>, can_download, download_url }` (bumps `access_count`) |
| unknown / revoked token | `404` |
| expired | `410` |
| wrong / missing password | `403` |
| `require_login` + anonymous | `401` |

`<safe fields>` is an allow-list — restricted/confidential fields (`storage_url`, `storage_key`,
`ocr_text`, …) are never exposed. Anonymous file streaming (`download_url`) is a follow-up; link
metadata resolves now.

---

## 5. UI

The fork dashboard renders the vault. The **Share** button is in the document preview header
(`routes/document-vault/components/document-preview`). It opens `DocumentShareDialog`
(`…/components/document-share-dialog`) with People / Roles / Departments / Link tabs and a
view/download/edit/full selector. The `document` resource is in the admin permission matrix
(`src/admin/config/module-actions.ts`) with a `share` action; gate the Share trigger on
`document:share` from `/admin/me/permissions` (UX only — the API middleware is the real boundary).

---

## 6. Tests

- **Unit** (pure logic): `src/modules/document-vault/__tests__/document-sharing.unit.spec.ts` —
  attribute aggregation, share-activeness, permission→action mapping, effective permission, token
  evaluation. Run: `pnpm test:unit -- --testPathPattern=document-sharing`.
- **HTTP integration:** `integration-tests/http/F3.2-document-vault-sharing.spec.ts` — share CRUD,
  the SC-01 stranger-denied guard, user/role-share grant + revoke, tiered-write, sensitivity
  masking, public link statuses, audit. Self-sufficient (creates its own users via `/auth/register`).
  Run: `pnpm test:integration:http -- --testPathPattern=F3.2-document-vault-sharing`.
- **Policy:** re-run `pnpm cerbos:seed` and exercise the matrix.

---

## 7. Diagnosis order (if sharing "doesn't work")

1. Confirm `getResourceAttributes("document")` in `src/api/middlewares.ts` returns the share +
   sensitivity attrs (the `...authz` spread). Missing → the silent bypass is back.
2. Confirm `pnpm cerbos:seed` ran after the last policy change (`select name from policy`).
3. Confirm the fork dist was rebuilt and pushed, and `node_modules/.vite` cleared, so cortex-base /
   the dev container see the new code.
4. Role share not matching? Confirm the share stored the role **name**, not id.
5. A department-less doc granting broad access? Confirm the same-department rule's `!= ''` guard is
   present and seeded.
