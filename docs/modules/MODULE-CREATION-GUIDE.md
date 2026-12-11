# Module Creation Guide

**Complete step-by-step workflow for adding a new Medusa module with Cerbos authorization that is never out of sync.**

> **Related docs:**
> - [Permissions — Adding New Modules](../permissions/ADDING_MODULES.md) — UAM permission matrix, middleware registration, audit trail (covers steps not in this guide)
> - [Cerbos Setup & Guide](../CERBOS.md) — Cerbos architecture and configuration reference
> - [Field-Level Authorization](../permissions/FIELD-LEVEL-AUTH.md) — How field masking/hiding works end-to-end
> - [Authorization Flow](../../docs/cerbos-authorization-flow.md) — Request → Cerbos decision walkthrough

> **Note on Cerbos policies:** This project uses **database-backed Cerbos policies** (not YAML files). All policies are declared as TypeScript in `src/modules/<name>/policy/index.ts` and pushed to Cerbos via `pnpm cerbos:seed`. Do **not** create YAML files in `cerbos/policies/` — they will be ignored.

---

## Table of Contents

1. [Overview](#overview)
2. [Step 1 — Folder Structure](#step-1--folder-structure)
3. [Step 2 — Define Models](#step-2--define-models)
4. [Step 3 — Export Models](#step-3--export-models)
5. [Step 4 — Create the Service](#step-4--create-the-service)
6. [Step 5 — Create the Module Entry Point](#step-5--create-the-module-entry-point)
7. [Step 6 — Register in medusa-config.ts](#step-6--register-in-medusa-configts)
8. [Step 7 — Generate the Migration](#step-7--generate-the-migration)
9. [Step 8 — Review & Run the Migration](#step-8--review--run-the-migration)
10. [Step 9 — Create the Policy Declaration](#step-9--create-the-policy-declaration)
    - [How this works](#how-this-works-read-before-writing-anything)
    - [9a. Resource policy rules](#9a-resource-policy-rules)
    - [9b. Field definitions](#9b-field-definitions)
    - [9c. Field policy](#9c-field-policy)
11. [Step 10 — Seed Cerbos Policies](#step-10--seed-cerbos-policies)
12. [Step 11 — Verify](#step-11--verify)
13. [Step 12 — Register in the Permission Matrix UI](#step-12--register-in-the-permission-matrix-ui)
14. [Adding Routes (API Endpoints)](#adding-routes-api-endpoints)
15. [Adding a Model to an Existing Module](#adding-a-model-to-an-existing-module)
16. [Field Definition Reference](#field-definition-reference)
16. [Common Mistakes](#common-mistakes)

---

## Overview

Every module in this project has **three coupled layers** that must be created together:

```
src/modules/<name>/
├── models/           ← Medusa DML models (database schema)
├── service.ts        ← Business logic (MedusaService)
├── index.ts          ← Module registration
├── migrations/       ← Auto-generated SQL (medusa db:generate)
├── types.ts          ← TypeScript input/output types (optional)
└── policy/
    └── index.ts      ← ⚠ MANDATORY: Cerbos authorization declaration
```

The `policy/index.ts` file is the **coupling point** between the database schema and the authorization system. If it is missing or has an empty `fieldDefinitions` array, field-level permissions are **silently bypassed** — data leaks without any error or warning.

The CI check (`pnpm check:policies`) enforces this and will fail the build if any module is missing its policy.

---

## Step 1 — Folder Structure

Create the directory tree. Replace `<name>` with your module's lowercase identifier (e.g. `crm`, `hrm`, `inventory`).

```bash
mkdir -p src/modules/<name>/models
mkdir -p src/modules/<name>/migrations
mkdir -p src/modules/<name>/policy
```

Resulting structure:
```
src/modules/<name>/
├── models/
├── migrations/
└── policy/
```

---

## Step 2 — Define Models

Create one file per entity in `src/modules/<name>/models/`. Use the Medusa DML API.

```typescript
// src/modules/<name>/models/my-entity.ts
import { model } from "@medusajs/framework/utils"

const MyEntity = model.define("my_entity", {
  id: model.id().primaryKey(),

  // -- Text fields --
  name: model.text(),
  description: model.text().nullable(),
  code: model.text().nullable(),

  // -- Number fields --
  amount: model.bigNumber(),          // for currency (stored with raw_ sibling)
  quantity: model.number().default(0),

  // -- Boolean fields --
  is_active: model.boolean().default(true),

  // -- Enum fields --
  status: model.enum(["draft", "active", "closed"]).default("draft"),

  // -- JSON fields --
  metadata: model.json().nullable(),

  // -- Date fields --
  due_date: model.dateTime().nullable(),

  // -- Relationships (text FK — enforced in migration SQL) --
  owner_id: model.text(),
  department_id: model.text().nullable(),
})

export default MyEntity
```

### DML type reference

| DML method | SQL type | Notes |
|---|---|---|
| `model.id()` | `text` | Auto-generates nanoid on insert |
| `model.text()` | `text` | |
| `model.number()` | `numeric` | Integer-like |
| `model.bigNumber()` | `numeric` + `jsonb raw_*` | For currency/precision — Medusa handles both columns |
| `model.boolean()` | `boolean` | |
| `model.dateTime()` | `timestamptz` | |
| `model.json()` | `jsonb` | |
| `model.enum([...])` | `text` with check | Pass array of string literals |
| `.nullable()` | adds `null` | Without it: NOT NULL |
| `.default(val)` | adds DEFAULT | |
| `.searchable()` | adds GIN index | For full-text search columns |

> **Tip:** Medusa automatically adds `created_at`, `updated_at`, and `deleted_at` columns to every model — do not declare them yourself.

---

## Step 3 — Export Models

Create `src/modules/<name>/models/index.ts` to re-export all models:

```typescript
// src/modules/<name>/models/index.ts
export { default as MyEntity } from "./my-entity"
export { default as MyOtherEntity } from "./my-other-entity"
```

---

## Step 4 — Create the Service

The service extends `MedusaService` with your model list. Medusa auto-generates CRUD methods for every model passed in.

```typescript
// src/modules/<name>/service.ts
import { MedusaService } from "@medusajs/framework/utils"
import { MyEntity, MyOtherEntity } from "./models"

class MyModuleService extends MedusaService({
  MyEntity,
  MyOtherEntity,
}) {
  // Auto-generated methods from MedusaService:
  //   createMyEntitys(data)
  //   updateMyEntitys(selector, data)
  //   deleteMyEntitys(ids)
  //   listMyEntitys(filters, config)
  //   retrieveMyEntity(id, config)
  //   listAndCountMyEntitys(filters, config)

  // Add custom business logic here:
  async activate(id: string): Promise<MyEntity> {
    const [entity] = await this.updateMyEntitys({ id }, { status: "active" })
    return entity
  }
}

export default MyModuleService
```

> **Note on method names:** MedusaService pluralizes model names. If your model is `MyEntity`, the generated method is `createMyEntitys` (with an `s`). For models ending in `y` it stays as `y` + `s` — not `ies`.

---

## Step 5 — Create the Module Entry Point

```typescript
// src/modules/<name>/index.ts
import { Module } from "@medusajs/framework/utils"
import MyModuleService from "./service"

export const MY_MODULE = "<name>"

export default Module(MY_MODULE, {
  service: MyModuleService,
})
```

The `MY_MODULE` constant is the identifier used to resolve the service from the DI container (`container.resolve("<name>")`).

---

## Step 6 — Register in medusa-config.ts

Add your module to the `modules` array in `medusa-config.ts`:

```typescript
modules: [
  { resolve: "./src/modules/pom" },
  { resolve: "./src/modules/uam" },
  { resolve: "./src/modules/dms" },
  { resolve: "./src/modules/<name>" },   // ← add this
],
```

---

## Step 7 — Generate the Migration

Medusa reads your model definitions and generates the migration SQL automatically:

```bash
pnpm exec medusa db:generate <name>
```

This creates a file at:
```
src/modules/<name>/migrations/Migration<timestamp>.ts
```

**Always open and review this file before running it.** Check that:
- Table names match your model names (Medusa prefixes with `mo_`)
- All columns and types look correct
- Indexes are present for foreign keys and frequently queried columns
- No unexpected changes to unrelated tables

> ⚠ **Never run `db:migrate` without reviewing the generated SQL first.** This is the highest-priority rule in `CLAUDE.md`.

If you need to add foreign key constraints, unique indexes, or seed data that Medusa's generator doesn't know about, add them manually to the migration file after generation.

**Example manual additions:**
```typescript
// After the generated table creation, add:
this.addSql(`
  ALTER TABLE "mo_my_entity"
  ADD CONSTRAINT "fk_my_entity_owner"
  FOREIGN KEY ("owner_id") REFERENCES "mo_user" ("id") ON DELETE CASCADE;
`)

this.addSql(`
  CREATE UNIQUE INDEX "IDX_mo_my_entity_code_unique"
  ON "mo_my_entity" ("code")
  WHERE deleted_at IS NULL;
`)
```

---

## Step 8 — Review & Run the Migration

After reviewing the generated migration:

```bash
pnpm exec medusa db:migrate
```

Verify the tables were created:
```bash
psql -U postgres -d medusa_dev -c "\dt mo_*"
```

If you need to roll back, check if the generated migration includes a `down()` method and run:
```bash
pnpm exec medusa db:migrate --revert
```

---

## Step 9 — Create the Policy Declaration

### How this works (read before writing anything)

> **tl;dr:** You write TypeScript. A one-time command pushes it to Cerbos. You never touch YAML or the Cerbos DB directly.

This project replaced the old YAML-file approach with a fully automated, type-safe pipeline:

```
Old (deprecated):
  hand-written .yaml files  →  manual kubectl/docker cp  →  Cerbos reads from filesystem
  Risk: typos, drift, no compile-time checks

New (this project):
  policy/index.ts  →  pnpm cerbos:seed  →  Cerbos PostgreSQL DB + UAM DB + Redis cache
  ✓ TypeScript compile-time validation
  ✓ GraphQL CodeGen enforces the schema shape
  ✓ One command to push everything
  ✓ CI guard prevents a module from being deployed without a policy
```

**What you write:** `src/modules/<name>/policy/index.ts` — the business rules in TypeScript (which roles can do what, which fields are sensitive).

**Where the DSL lives:** The policy-authoring DSL — the builder functions **and** the type interfaces — is owned by the **`@cortex/authz`** package (in `cortex-core`). Import directly from `@cortex/authz`, as the real module policies do. (Older revisions of this guide told you to import from `src/lib/cerbos/builders` and `src/lib/cerbos/types`; those re-export shims were removed during the authz migration and no longer exist.) What stays in this repo is the policy *declaration* per module plus its registration in `src/lib/cerbos/policy-registry.ts`.

**What the generated types do:** The TypeScript *type interfaces* (`IModulePolicy`, `FieldDefinition`, `PolicyRule`, etc.) are generated by GraphQL CodeGen from `policy-schema.graphql` (now in `@cortex/authz/src/policy/`). If you mistype a field name or use a wrong value, TypeScript tells you at compile time — before anything reaches Cerbos. CodeGen generates type shapes only; you author the business rules.

**What the builders do:** The factory helpers (`rule()`, `fieldDef()`, `resourcePolicy()`, `fieldPolicy()`, `expr()`, `allOf()`, `anyOf()`, `when()`) make writing policies cleaner and less repetitive. Using them is the recommended approach.

**Full automated flow:**
```
1. You write policy/index.ts  (once, using builders)
2. TypeScript compiler + CodeGen-generated types validate your work
3. pnpm cerbos:seed
   ├── pushes resource policy  →  Cerbos PostgreSQL DB
   ├── pushes field policy     →  Cerbos PostgreSQL DB
   ├── seeds field definitions →  UAM DB (MoFieldDefinition table)
   └── invalidates Redis cache →  stale permissions flushed
4. Done. The server reads fresh policies from Cerbos on next request.
```

You do **not** need to restart the server or touch any database directly.

---

### Create the file

```bash
# Create the policy directory (if not already done in Step 1)
mkdir -p src/modules/<name>/policy
```
```powershell
# PowerShell
New-Item -ItemType Directory -Force src/modules/<name>/policy
```

Create `src/modules/<name>/policy/index.ts`.

---

### 9a. Resource Policy Rules

**Recommended: use `resourcePolicy()` + `rule()` from builders**

```typescript
// src/modules/<name>/policy/index.ts
import { resourcePolicy, fieldPolicy, fieldDef, expr, allOf } from "@cortex/authz"
import type { IModulePolicy } from "@cortex/authz"

export const myEntityPolicy: IModulePolicy = resourcePolicy({
  resourceKind: "my_entity",          // must match the resource string in authorizationMiddleware
  version: "default",
  derivedRolesImports: [],

  rules: [
    // Super admin: unrestricted
    rule({ actions: ["*"], effect: "EFFECT_ALLOW", roles: ["super_admin"] }),

    // Owner: full self-management
    rule({
      actions: ["read", "update", "delete"],
      effect: "EFFECT_ALLOW",
      roles: ["*"],
      condition: { match: expr("request.resource.attr.created_by == request.principal.id") },
    }),

    // Managers: read + update (not delete)
    rule({ actions: ["read", "update"], effect: "EFFECT_ALLOW", roles: ["manager", "admin"] }),

    // All authenticated users: create + read
    rule({ actions: ["create", "read"], effect: "EFFECT_ALLOW", roles: ["*"] }),
  ],
```

> The `rule()`, `resourcePolicy()`, and other builder functions simply return the object you pass in — they exist to give you autocomplete and compile-time type checking. You get the same result as writing a plain object literal, but with better IDE support.

**Common actions to use:** `create`, `read`, `list`, `update`, `delete`, `approve`, `reject`, `submit`, `cancel`, `share`, `download`, `export`

**Cerbos CEL expression variables:**
- `request.principal.id` — user ID
- `request.principal.roles` — user's roles (array)
- `request.principal.attr.*` — user attributes (department, seniority_level, custom_permissions, etc.)
- `request.resource.attr.*` — resource attributes passed from your middleware (created_by, status, amount, department, etc.)

---

### 9b. Field Definitions

Map every field your API exposes to a `fieldDef()`. The key decisions are `sensitivity` and `editable`.

```typescript
  fieldDefinitions: [
    // ── System fields (never editable, publicly identifiable) ──────────────
    fieldDef({ fieldName: "id",          displayName: "ID",          category: "system",     sensitivity: "public",       editable: false }),
    fieldDef({ fieldName: "created_at",  displayName: "Created At",  category: "system",     sensitivity: "public",       editable: false }),
    fieldDef({ fieldName: "updated_at",  displayName: "Updated At",  category: "system",     sensitivity: "public",       editable: false }),
    fieldDef({ fieldName: "created_by",  displayName: "Created By",  category: "system",     sensitivity: "internal",     editable: false }),

    // ── Basic info (visible to all internal users) ──────────────────────────
    fieldDef({ fieldName: "name",        displayName: "Name",        category: "basic_info", sensitivity: "public",       editable: true  }),
    fieldDef({ fieldName: "status",      displayName: "Status",      category: "basic_info", sensitivity: "public",       editable: false }), // managed by workflow
    fieldDef({ fieldName: "description", displayName: "Description", category: "basic_info", sensitivity: "internal",     editable: true  }),

    // ── Financial (managers+ only) ──────────────────────────────────────────
    fieldDef({ fieldName: "amount",      displayName: "Amount",      category: "financial",  sensitivity: "confidential", editable: true  }),

    // ── Restricted (admin only, show last 4 when masked) ───────────────────
    fieldDef({ fieldName: "tax_id",      displayName: "Tax ID",      category: "financial",  sensitivity: "restricted",   editable: false,
      maskConfig: { type: "partial", showLast: 4 } }),
  ],
```

**Sensitivity level guidelines:**

| Sensitivity | Who can view | Typical fields |
|---|---|---|
| `public` | Everyone (any role) | ID, name, status, dates, reference numbers |
| `internal` | All authenticated staff | Email, department, description, created_by |
| `confidential` | Managers, directors, admin | Financial amounts, margin %, personal details |
| `restricted` | Admin, HR admin only | Salary, bank account, tax ID, internal URLs |
| `secret` | Super admin only | Encryption keys, passwords |

**Editable field guidelines:**

| `editable` | When to use |
|---|---|
| `true` | User can PUT/PATCH this field via the API |
| `false` | System-managed (ID, timestamps, computed values, status managed by workflow) |

> **Do not leave any field out.** Fields not in `fieldDefinitions` pass through the API unfiltered — they are treated as view-only by the service but Cerbos cannot mask or hide them.

---

### 9c. Field Policy

Define who can view/edit/mask each field based on its sensitivity. Use `fieldPolicy()` + `rule()` from builders:

```typescript
  fieldPolicy: fieldPolicy({
    resourceKind: "field:my_entity",   // must be "field:" + resourceKind above
    version: "default",
    rules: [
      // Super admin: all actions on all fields
      rule({ name: "super_admin_all_fields", actions: ["view", "edit", "view_masked"], effect: "EFFECT_ALLOW", roles: ["super_admin"] }),

      // Public fields: visible to all
      rule({ name: "public_fields_viewable", actions: ["view"], effect: "EFFECT_ALLOW", roles: ["*"],
        condition: { match: expr("request.resource.attr.sensitivity == 'public'") } }),

      // Internal fields: visible to all authenticated users
      rule({ name: "internal_fields_viewable", actions: ["view"], effect: "EFFECT_ALLOW", roles: ["*"],
        condition: { match: expr("request.resource.attr.sensitivity == 'internal'") } }),

      // Confidential: managers and above can view
      rule({ name: "managers_view_confidential", actions: ["view"], effect: "EFFECT_ALLOW",
        roles: ["manager", "senior_manager", "director", "admin"],
        condition: { match: expr("request.resource.attr.sensitivity == 'confidential'") } }),

      // Restricted: admin only
      rule({ name: "admin_view_restricted", actions: ["view"], effect: "EFFECT_ALLOW", roles: ["admin"],
        condition: { match: expr("request.resource.attr.sensitivity == 'restricted'") } }),

      // Masked view of restricted fields for support roles
      rule({ name: "support_view_masked", actions: ["view_masked"], effect: "EFFECT_ALLOW", roles: ["support", "viewer"],
        condition: { match: expr("request.resource.attr.sensitivity in ['confidential', 'restricted']") } }),

      // Edit: only editable fields, internal sensitivity or below
      rule({ name: "managers_edit_fields", actions: ["edit"], effect: "EFFECT_ALLOW", roles: ["manager", "admin"],
        condition: { match: allOf(
          expr("request.resource.attr.editable == true"),
          expr("request.resource.attr.sensitivity in ['public', 'internal']"),
        ) } }),
    ],
  }),
})
```

> **`allOf()` / `anyOf()` / `noneOf()`** are builder helpers for multi-condition matches. `allOf(a, b)` compiles to `{ all: { of: [a, b] } }`, `anyOf(a, b)` to `{ any: { of: [a, b] } }`.

---

**Complete policy file using builders:**

<details>
<summary>Click to expand a complete minimal policy file (recommended pattern)</summary>

```typescript
// src/modules/<name>/policy/index.ts
import { resourcePolicy, fieldPolicy, fieldDef, expr, allOf } from "@cortex/authz"
import type { IModulePolicy } from "@cortex/authz"

export const myEntityPolicy: IModulePolicy = resourcePolicy({
  resourceKind: "my_entity",
  version: "default",
  derivedRolesImports: [],
  rules: [
    rule({ actions: ["*"],                        effect: "EFFECT_ALLOW", roles: ["super_admin"] }),
    rule({ actions: ["create", "read"],           effect: "EFFECT_ALLOW", roles: ["*"] }),
    rule({ actions: ["update", "delete"],         effect: "EFFECT_ALLOW", roles: ["*"],
      condition: { match: expr("request.resource.attr.created_by == request.principal.id") } }),
    rule({ actions: ["read", "update", "delete"], effect: "EFFECT_ALLOW", roles: ["manager", "admin"] }),
  ],
  fieldDefinitions: [
    fieldDef({ fieldName: "id",          displayName: "ID",          category: "system",     sensitivity: "public",   editable: false }),
    fieldDef({ fieldName: "name",        displayName: "Name",        category: "basic_info", sensitivity: "public",   editable: true  }),
    fieldDef({ fieldName: "description", displayName: "Description", category: "basic_info", sensitivity: "internal", editable: true  }),
    fieldDef({ fieldName: "created_by",  displayName: "Created By",  category: "system",     sensitivity: "internal", editable: false }),
  ],
  fieldPolicy: fieldPolicy({
    resourceKind: "field:my_entity",
    version: "default",
    rules: [
      rule({ name: "super_admin_all", actions: ["view", "edit", "view_masked"], effect: "EFFECT_ALLOW", roles: ["super_admin"] }),
      rule({ name: "public_view",     actions: ["view"], effect: "EFFECT_ALLOW", roles: ["*"],
        condition: { match: expr("request.resource.attr.sensitivity == 'public'") } }),
      rule({ name: "internal_view",   actions: ["view"], effect: "EFFECT_ALLOW", roles: ["*"],
        condition: { match: expr("request.resource.attr.sensitivity == 'internal'") } }),
      rule({ name: "manager_edit",    actions: ["edit"], effect: "EFFECT_ALLOW", roles: ["manager", "admin"],
        condition: { match: allOf(
          expr("request.resource.attr.editable == true"),
          expr("request.resource.attr.sensitivity in ['public', 'internal']"),
        ) } }),
    ],
  }),
})
```
</details>

<details>
<summary>Alternative: plain object literal (no builders — compatible with existing module policies)</summary>

```typescript
// Plain object syntax — identical output, no builder helpers
import type { IModulePolicy } from "@cortex/authz"

export const myEntityPolicy: IModulePolicy = {
  resourceKind: "my_entity",
  version: "default",
  derivedRolesImports: [],
  rules: [
    { actions: ["*"],                        effect: "EFFECT_ALLOW", roles: ["super_admin"] },
    { actions: ["create", "read"],           effect: "EFFECT_ALLOW", roles: ["*"] },
    { actions: ["update", "delete"],         effect: "EFFECT_ALLOW", roles: ["*"],
      condition: { match: { expr: "request.resource.attr.created_by == request.principal.id" } } },
    { actions: ["read", "update", "delete"], effect: "EFFECT_ALLOW", roles: ["manager", "admin"] },
  ],
  fieldDefinitions: [
    { fieldName: "id",          displayName: "ID",          category: "system",     sensitivity: "public",   editable: false },
    { fieldName: "name",        displayName: "Name",        category: "basic_info", sensitivity: "public",   editable: true  },
    { fieldName: "description", displayName: "Description", category: "basic_info", sensitivity: "internal", editable: true  },
    { fieldName: "created_by",  displayName: "Created By",  category: "system",     sensitivity: "internal", editable: false },
  ],
  fieldPolicy: {
    resourceKind: "field:my_entity",
    version: "default",
    rules: [
      { name: "super_admin_all", actions: ["view", "edit", "view_masked"], effect: "EFFECT_ALLOW", roles: ["super_admin"] },
      { name: "public_view",     actions: ["view"], effect: "EFFECT_ALLOW", roles: ["*"],
        condition: { match: { expr: "request.resource.attr.sensitivity == 'public'" } } },
      { name: "internal_view",   actions: ["view"], effect: "EFFECT_ALLOW", roles: ["*"],
        condition: { match: { expr: "request.resource.attr.sensitivity == 'internal'" } } },
      { name: "manager_edit",    actions: ["edit"], effect: "EFFECT_ALLOW", roles: ["manager", "admin"],
        condition: { match: { all: { of: [
          { expr: "request.resource.attr.editable == true" },
          { expr: "request.resource.attr.sensitivity in ['public', 'internal']" },
        ] } } } },
    ],
  },
}
```
</details>

> **How do I know my types are correct?** The policy types are already generated and shipped by `@cortex/authz` — you do **not** run codegen to author a module policy. Just type-check your `policy/index.ts` with `pnpm build` (the CI build command); any structural mistake (wrong field name, invalid enum value, missing required property) is a compile error and never reaches Cerbos. You only regenerate types if you change the schema itself, and that schema (`policy-schema.graphql`) now lives in `cortex-core/packages/authz/src/policy/` — regenerate and rebuild it there, not in this repo.

---

## Step 10 — Seed Cerbos Policies

Register your policy in the seeder, then push it to Cerbos and UAM.

### 10a. Register in the policy registry

Open `src/lib/cerbos/policy-registry.ts` and add your policy to the imports and the `MODULE_POLICIES` list. This is the single source of truth — the seeder **and** the `/admin/cerbos-resources` route both read it:

```typescript
// Add import at top of file:
import { myEntityPolicy } from "../../modules/<name>/policy"

// Add to MODULE_POLICIES:
export const MODULE_POLICIES: SeedEntry[] = [
  { policy: purchaseOrderPolicy, fieldDefModule: "purchase_order" },
  { policy: contractPolicy,      fieldDefModule: "contract" },
  { policy: vendorPolicy,        fieldDefModule: "vendor" },
  { policy: rolePolicy,          fieldDefModule: "user" },
  { policy: documentPolicy,      fieldDefModule: "document" },
  { policy: myEntityPolicy,      fieldDefModule: "my_entity" },  // ← add this
]
```

> **⚠ This step is the one the CI guard can NOT catch.** `pnpm check:policies`
> verifies your `policy/index.ts` exists with non-empty `fieldDefinitions`, but
> it cannot tell whether you *registered* it here. A module with a perfect
> policy that is missing from `MODULE_POLICIES` never gets seeded → Cerbos has
> no policy for it → the resource silently defaults to **ALLOW**. Always add the
> entry in the same change as the policy file, and have your reviewer confirm it.

> **Note on `fieldDefModule`:** This is the module name your field definitions are stored under in the UAM DB (`MoFieldDefinition.module`). It must match the `module` string you pass to `CerbosFieldAuthService.getFieldPermissions(principal, module)` when building your API routes. By convention it equals `policy.resourceKind`.

> **Registry validation guard (automatic, at seed time):** before seeding, the
> seeder runs `validatePolicyRegistry()` from `@cortex/authz` over
> `MODULE_POLICIES`. It aborts the seed (loudly) if any policy has a
> `fieldPolicy.resourceKind` that isn't exactly `"field:" + resourceKind`, an
> empty `fieldDefinitions`, a missing `fieldPolicy`, or a duplicate
> `resourceKind` — the typos that otherwise silently disable authorization. You
> don't call it yourself; you'll just see `[Seeder] Registry validation OK (N
> module policies).` on a healthy registry.

### 10b. Run the seeder

Cerbos must be running before seeding. Start it if not already running:

```bash
docker compose up -d cerbos   # any shell; cerbos has no compose profile
```

Then seed:

```bash
pnpm cerbos:seed
```

Expected output:
```
[Seeder] Cerbos is healthy — starting policy seed...
[Seeder] Registry validation OK (N module policies).

[Seeder] Module: my_entity
  ✓ Resource policy:   my_entity
  ✓ Field policy:      field:my_entity
  ✓ Field definitions: 4 fields → module "my_entity"
  ✓ Cache invalidated: my_entity

[Seeder] Done. N policies now in Cerbos DB.
```

---

## Step 11 — Verify

### Check policy completeness (CI guard)

```bash
pnpm check:policies
```

Expected output:
```
✓ Modules with valid policy declarations:
  ✓ dms
  ✓ pom
  ✓ uam
  ✓ <name>

✓ All 4 modules have valid policy declarations.
```

If this fails, fix the reported issue before merging.

### Manually test a Cerbos decision

```bash
curl -s http://localhost:3592/api/check/resources \
  -H "Content-Type: application/json" \
  -d '{
    "principal": { "id": "user_123", "roles": ["manager"] },
    "resources": [{
      "resource": {
        "kind": "my_entity",
        "id": "entity_1",
        "attr": { "created_by": "user_456", "status": "draft" }
      },
      "actions": ["read", "update", "delete"]
    }]
  }' | jq .
```

---

## Step 12 — Register in the Permission Matrix UI

Once Cerbos policies are seeded, register the new module in the admin permission matrix so roles can be assigned permissions for it.

Open `src/admin/config/module-actions.ts` and add your module to `MODULE_DEFINITIONS`:

```typescript
{
  id: "<name>",                     // Must match policy.resourceKind exactly
  label: "My Module",               // Display name in the Permission Matrix UI
  category: "Operations",           // Group heading (use existing or create new)
  actions: [
    { id: "read",   label: "View",   description: "View records" },
    { id: "create", label: "Create", description: "Create new records" },
    {
      id: "update",
      label: "Edit",
      description: "Edit records",
      availableConditions: ["only_own", "allowed_statuses"],
      defaultConditions: { allowed_statuses: ["draft"] },
    },
    { id: "delete", label: "Delete", description: "Delete records",
      availableConditions: ["only_own"] },
  ],
},
```

Then add the route→resource mapping in `src/api/middlewares.ts`:

```typescript
const ROUTE_RESOURCE_MAP: Record<string, string> = {
  // ... existing entries
  "/admin/<name>": "<name>",
}
```

And register the middleware matcher:

```typescript
{ matcher: "/admin/<name>*", middlewares: [authorizationMiddleware] },
```

Full details including condition fields, amount limits, and audit trail registration are in [Adding New Modules](../permissions/ADDING_MODULES.md).

---

## Adding Routes (API Endpoints)

API routes go in `src/api/`. The authorization middleware must be applied to every route that exposes your module's data.

```typescript
// src/api/admin/my-entities/route.ts
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { authorizationMiddleware } from "../../../middlewares/authorization"
import { fieldFilterMiddleware } from "../../../middlewares/field-filter"

export const GET = [
  authorizationMiddleware({ resource: "my_entity", action: "read" }),
  fieldFilterMiddleware({ module: "my_entity" }),
  async (req: MedusaRequest, res: MedusaResponse) => {
    const myModuleService = req.scope.resolve("<name>")
    const entities = await myModuleService.listMyEntitys()
    res.json({ entities })
  },
]

export const POST = [
  authorizationMiddleware({ resource: "my_entity", action: "create" }),
  async (req: MedusaRequest, res: MedusaResponse) => {
    const myModuleService = req.scope.resolve("<name>")
    const entity = await myModuleService.createMyEntitys(req.body)
    res.status(201).json({ entity })
  },
]
```

The `resource` string in `authorizationMiddleware` must match `policy.resourceKind`. The `module` string in `fieldFilterMiddleware` must match `fieldDefModule` in the seeder.

---

## Adding a Model to an Existing Module

When you add a new model (new table) to an **existing** module, the process is:

1. **Create the model file** (`models/new-model.ts`) — same as Step 2
2. **Export it** from `models/index.ts` — same as Step 3
3. **Register it in the service** — add it to the `MedusaService({...})` call
4. **Generate a new migration** — `pnpm exec medusa db:generate <module-name>`
5. **Review and run** — same as Steps 7–8
6. **Update the policy** — add the new model's fields to `policy/index.ts`:
   - Add to `fieldDefinitions` in the relevant `IModulePolicy` (or create a new one for the new resource kind)
   - Add/update field policy rules if the new model has different sensitivity tiers
7. **Re-seed** — `pnpm cerbos:seed`
8. **Verify** — `pnpm check:policies`

> If the new model has a **different resource kind** from the existing ones in the module (i.e., it needs separate Cerbos resource-level authorization), add a new `IModulePolicy` export and register it in the seeder separately.

---

## Field Definition Reference

### Sensitivity levels — what each means

| Level | Cerbos resource attr value | Typical fields |
|---|---|---|
| `public` | `'public'` | ID, reference number, name, status, public dates |
| `internal` | `'internal'` | Email, department, description, created_by, role name |
| `confidential` | `'confidential'` | Financial amounts, margin %, performance scores, personal address |
| `restricted` | `'restricted'` | Salary, bank account, tax ID, NRIC/SSN, internal storage URLs |
| `secret` | `'secret'` | API keys, tokens, private keys — almost never exposed via field API |

### Categories — for grouping in the UAM field catalogue

| Category | Use for |
|---|---|
| `system` | `id`, `created_at`, `updated_at`, `created_by`, `deleted_at` |
| `basic_info` | Name, title, status, description, reference numbers |
| `financial` | Amounts, costs, margins, account numbers, budgets |
| `contact` | Email, phone, address |
| `organization` | Department, team, location, manager |
| `hr` | Salary, employment type, start date, performance |
| `content` | File content, OCR text, AI summaries |
| `metadata` | Tags, labels, custom JSON attributes |

### Mask config — for `restricted` / `confidential` fields shown to support roles

```typescript
// Show last 4 characters: "••••••1234"
maskConfig: { type: "partial", showLast: 4 }

// Full mask (default): "••••••••"
maskConfig: { type: "full" }

// SHA-256 hash truncated to 8 hex chars (irreversible)
maskConfig: { type: "hash" }
```

Only specify `maskConfig` when the field has `sensitivity: "restricted"` or `"confidential"` AND you want support/viewer roles to see a masked (not hidden) value via `view_masked` action in Cerbos.

---

## Common Mistakes

### 1. Empty `fieldDefinitions: []`

**Symptom:** All fields visible to all users regardless of role.

**Cause:** The CI check catches `fieldDefinitions: []` but an empty array means `CerbosFieldAuthService.getFieldPermissions()` returns an empty map, so the field filter middleware has nothing to filter — all fields pass through.

**Fix:** Add a `FieldDefinition` entry for every field the API returns.

---

### 2. `resourceKind` mismatch between policy and middleware

**Symptom:** Cerbos returns `EFFECT_DENY` for all requests to the new module.

**Cause:** The `resource` string in `authorizationMiddleware({ resource: "..." })` doesn't match `policy.resourceKind`.

**Fix:** They must be identical strings. Convention: `snake_case` matching the primary model's table name without the `mo_` prefix.

---

### 3. `fieldPolicy.resourceKind` not matching `"field:" + resourceKind`

**Symptom:** Field permissions not enforced — all fields visible.

**Cause:** Cerbos looks up the field policy by the kind `field:<module>`. If the policy was seeded with a different kind, no rules apply.

**Fix:** Always set `fieldPolicy.resourceKind = "field:" + policy.resourceKind`.

---

### 4. Seeder not re-run after policy change

**Symptom:** Code change to `policy/index.ts` has no effect in the running server.

**Cause:** Changes to the policy file only take effect after `pnpm cerbos:seed` pushes them to the Cerbos database. Redis also caches field permissions for 60 seconds (configurable via `FIELD_PERM_CACHE_TTL`, default `60`).

**Fix:**
```bash
pnpm cerbos:seed    # push new policies to Cerbos DB + invalidates Redis cache
```

Re-run `pnpm cerbos:seed` after every policy change during development —
there is no auto-seed on `pnpm dev` (Medusa v2 does not run `src/loaders/*`).
Deployed containers seed on every start via `docker/entrypoint.sh`.

---

### 5. Migration not generated after adding a model

**Symptom:** `MedusaError: relation "mo_new_table" does not exist`

**Cause:** Model added to service and models/index.ts but `pnpm exec medusa db:generate` was not run.

**Fix:** Run `pnpm exec medusa db:generate <module>` then `pnpm exec medusa db:migrate`.

---

### 6. `fieldDefModule` in seeder doesn't match `module` in middleware

**Symptom:** `CerbosFieldAuthService` returns empty permissions for the new module.

**Cause:** The field definitions are stored in UAM DB under the `module` name set by `fieldDefModule` in the seeder. The field filter middleware must use the same string when calling `getFieldPermissions(principal, module)`.

**Fix:** Use the same string in both places. Typically this is the same as `policy.resourceKind`.

---

## Quick Reference Checklist

When creating a new module, tick each item before marking it done:

```
Module code
  ☐ src/modules/<name>/models/<entity>.ts         — model defined
  ☐ src/modules/<name>/models/index.ts            — model exported
  ☐ src/modules/<name>/service.ts                 — MedusaService created
  ☐ src/modules/<name>/index.ts                   — Module() registered
  ☐ medusa-config.ts                              — module added to modules[]

Database
  ☐ pnpm exec medusa db:generate <name>                 — migration generated
  ☐ Migration reviewed (SQL correct, no regressions)
  ☐ pnpm exec medusa db:migrate                         — migration run

Authorization (MANDATORY)
  ☐ src/modules/<name>/policy/index.ts            — policy file created
  ☐ policy.resourceKind matches middleware resource string
  ☐ policy.fieldPolicy.resourceKind == "field:" + policy.resourceKind
  ☐ fieldDefinitions covers every exposed API field (no empty array)
  ☐ sensitivity levels reviewed against data classification policy
  ☐ Seeder updated: import added + entry added to modules[]
  ☐ pnpm cerbos:seed                           — policies pushed to Cerbos
  ☐ pnpm check:policies                        — CI guard passes

Permission Matrix UI
  ☐ Module added to MODULE_DEFINITIONS in src/admin/config/module-actions.ts
  ☐ Route mapping added to ROUTE_RESOURCE_MAP in src/api/middlewares.ts
  ☐ Middleware matcher registered in defineMiddlewares
  ☐ Resource added to audit trail filter in src/admin/routes/audit/page.tsx

Routes
  ☐ authorizationMiddleware applied to all routes
  ☐ fieldFilterMiddleware applied to all GET routes
  ☐ fieldValidateMiddleware applied to all PUT/PATCH routes
```
