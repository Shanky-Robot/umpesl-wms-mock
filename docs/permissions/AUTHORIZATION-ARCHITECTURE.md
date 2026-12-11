# Authorization Architecture

> Complete guide to how Cortex enforces access control across frontend, API, and field levels using Cerbos, UAM, and Redis.

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Data Model (UAM Database)](#2-data-model-uam-database)
3. [Policy Seeding Flow](#3-policy-seeding-flow)
4. [Request Authorization Flow](#4-request-authorization-flow)
5. [User Permission Aggregation](#5-user-permission-aggregation)
6. [Cerbos CEL Expression Reference](#6-cerbos-cel-expression-reference)
7. [UAM → Cerbos Data Flow](#7-uam--cerbos-data-flow)
8. [Field-Level Permissions](#8-field-level-permissions)
9. [Frontend Permission Checks](#9-frontend-permission-checks)
10. [Cerbos Database Implementation](#10-cerbos-database-implementation)
11. [Derived Roles](#11-derived-roles)
12. [Worked Example](#12-worked-example)
13. [Key Files Reference](#13-key-files-reference)

---

## 1. System Overview

The Cortex uses a **three-layer authorization model**. The frontend layers are UX conveniences; the server layers are the security boundary.

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Admin Dashboard (Browser)                    │
│                                                                     │
│  ┌──────────────────┐  ┌───────────────┐  ┌──────────────────────┐ │
│  │  Sidebar Filter   │  │  ModuleGate   │  │   PermissionGate     │ │
│  │  (CSS injection)  │  │  (page wrap)  │  │   (action-level)     │ │
│  └────────┬──────────┘  └──────┬────────┘  └─────────┬────────────┘ │
│           └────────────┬───────┘─────────────────────┘              │
│                        ▼                                            │
│               GET /admin/me/permissions                              │
│               (reads from UAM DB)                                   │
└────────────────────────┬────────────────────────────────────────────┘
                         │  HTTP requests
                         ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        Medusa API Server                             │
│                                                                     │
│  ┌───────────────────────────┐   ┌──────────────────────────────┐  │
│  │  authorizationMiddleware  │   │  fieldFilterMiddleware        │  │
│  │  (resource-level)         │   │  (field-level)                │  │
│  │                           │   │                               │  │
│  │  1. Map route → resource  │   │  1. Intercept res.json()      │  │
│  │  2. Load user context     │   │  2. Load field permissions    │  │
│  │  3. Call Cerbos ──────────┤   │  3. Call Cerbos (batched) ────┤  │
│  │  4. ALLOW / DENY          │   │  4. Filter/mask/hide fields   │  │
│  └───────────┬───────────────┘   └───────────────┬──────────────┘  │
│              │                                   │                  │
│              ▼                                   ▼                  │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │                      Cerbos Engine                            │   │
│  │              (HTTP API on port 3592)                           │   │
│  │                                                               │   │
│  │  Evaluates TypeScript-declared policies using CEL:            │   │
│  │  • Resource policies  (purchase_order, vendor, etc.)          │   │
│  │  • Field policies     (field:purchase_order, etc.)            │   │
│  │  • Derived roles      (owner, department_member, etc.)        │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                                                                     │
│  ┌──────────────┐   ┌──────────────┐   ┌─────────────────────┐     │
│  │  UAM Module   │   │    Redis     │   │  PostgreSQL (UAM)   │     │
│  │  (service)    │   │  (cache)     │   │  (roles, perms)     │     │
│  └──────────────┘   └──────────────┘   └─────────────────────┘     │
└─────────────────────────────────────────────────────────────────────┘
```

**Frontend = visibility. Server = enforcement. Both are needed.**

| Concern | Mechanism | Data Source | Runs Where | Security Level |
|---------|-----------|-------------|------------|----------------|
| Sidebar visibility | CSS injection | UAM DB | Browser | UX only |
| Page access | ModuleGate component | UAM DB | Browser | UX only |
| Button/action visibility | PermissionGate | UAM DB | Browser | UX only |
| API request authorization | authorizationMiddleware | Cerbos | Server | **Enforcement** |
| Field visibility | fieldFilterMiddleware | Cerbos + Redis | Server | **Enforcement** |
| Field edit validation | fieldValidateMiddleware | Cerbos + Redis | Server | **Enforcement** |

---

## 2. Data Model (UAM Database)

The UAM module stores all role and permission data. Cerbos stores policy rules; UAM stores user-role assignments and the permission matrix.

```
┌─────────────────────────┐
│         Role            │
├─────────────────────────┤
│ id          (PK)        │
│ name        (unique)    │
│ display_name            │
│ description             │
│ is_default              │
└────────┬────────────────┘
         │ 1:N
         ▼
┌─────────────────────────┐        ┌─────────────────────────┐
│    RolePermission       │        │      UserRole           │
├─────────────────────────┤        ├─────────────────────────┤
│ id          (PK)        │        │ id          (PK)        │
│ role_id     (FK→Role)   │        │ user_id     (FK→User)   │
│ resource    (text)      │        │ role_id     (FK→Role)   │
│ action      (text)      │        │ assigned_by             │
│ conditions  (json)      │        │ is_active               │
└─────────────────────────┘        └─────────────────────────┘

┌─────────────────────────┐        ┌─────────────────────────┐
│    UserAttribute        │        │  RoleFieldPermission    │
├─────────────────────────┤        ├─────────────────────────┤
│ id          (PK)        │        │ id          (PK)        │
│ user_id     (FK→User)   │        │ role_id     (FK→Role)   │
│ attribute_key           │        │ field_definition_id     │
│ attribute_value (json)  │        │ permission_level        │
└─────────────────────────┘        │ masking_strategy        │
                                   └─────────────────────────┘

┌─────────────────────────┐        ┌─────────────────────────┐
│   FieldDefinition       │        │  ApprovalDelegation     │
├─────────────────────────┤        ├─────────────────────────┤
│ id          (PK)        │        │ id          (PK)        │
│ module      (text)      │        │ delegator_id            │
│ field_name  (text)      │        │ delegate_id             │
│ field_type  (enum)      │        │ resource_type           │
│ sensitivity (enum)      │        │ actions (json)          │
│ description             │        │ start_date              │
│ is_pii                  │        │ end_date                │
│ is_required             │        │ is_active               │
└─────────────────────────┘        └─────────────────────────┘

┌─────────────────────────┐        ┌─────────────────────────┐
│    SeniorityLevel       │        │  ApprovalPermission     │
├─────────────────────────┤        ├─────────────────────────┤
│ id          (PK)        │        │ id          (PK)        │
│ name        (text)      │        │ role_id     (FK→Role)   │
│ level       (number)    │        │ resource    (text)      │
│ approval_limit (number) │        │ action      (text)      │
│ description             │        │ max_amount  (number)    │
└─────────────────────────┘        │ conditions  (json)      │
                                   └─────────────────────────┘
```

### Permission Aggregation

When a user has multiple roles, permissions are **aggregated using the most-permissive strategy**:

```
User has roles: [procurement_officer, finance_reviewer]

procurement_officer grants:  { purchase_order: { read, create, submit } }
finance_reviewer grants:     { purchase_order: { read, approve }, invoice: { read } }

Aggregated:                  { purchase_order: { read, create, submit, approve },
                               invoice: { read } }
```

---

## 3. Policy Seeding Flow

Cerbos policies are **TypeScript, not YAML**. They live in each module's `policy/index.ts` and are pushed to the Cerbos database.

```
┌─────────────────────────────────────────────────────────────────┐
│                     npm run cerbos:seed                          │
│                                                                 │
│  1. Import all policy declarations:                             │
│     src/modules/pom/policy/index.ts  → pomPolicy                │
│     src/modules/pom/policy/index.ts  → pomFieldPolicy           │
│     @cortex/uam (package)          → user/role policies       │
│     src/modules/document-vault/policy → documentPolicy          │
│     ... (every module)                                          │
│                                                                 │
│  2. For each policy:                                            │
│     a. Convert TypeScript → Cerbos API JSON format              │
│     b. PUT to Cerbos Admin API (http://localhost:3592)          │
│        endpoint: /admin/policy                                  │
│     c. Policy stored in Cerbos PostgreSQL database              │
│                                                                 │
│  3. For each field policy:                                      │
│     a. Convert fieldDefinitions → FieldDefinition DB rows       │
│     b. Upsert into UAM database (FieldDefinition table)         │
│     c. Convert fieldPolicy → Cerbos API JSON format             │
│     d. PUT to Cerbos Admin API                                  │
│                                                                 │
│  4. Invalidate Redis field permission cache                     │
└─────────────────────────────────────────────────────────────────┘

Flow:
  policy/index.ts ──→ seed script ──→ Cerbos Admin API ──→ Cerbos PostgreSQL DB
                           │
                           └──→ UAM PostgreSQL DB (FieldDefinition rows)
                           └──→ Redis cache invalidation
```

### Policy declaration example

```typescript
// src/modules/pom/policy/index.ts
import { resourcePolicy, fieldPolicy, fieldDef, expr, allOf } from "@cortex/authz"

export const pomPolicy = resourcePolicy({
  resourceKind: "purchase_order",
  rules: [
    rule({
      actions: ["read"],
      effect: "EFFECT_ALLOW",
      roles: ["*"],
      condition: expr(
        'has(P.attr.custom_permissions) && ' +
        'has(P.attr.custom_permissions.purchase_order) && ' +
        'P.attr.custom_permissions.purchase_order.read == true'
      ),
    }),
    rule({
      actions: ["approve"],
      effect: "EFFECT_ALLOW",
      roles: ["*"],
      condition: allOf([
        expr('P.attr.custom_permissions.purchase_order.approve == true'),
        expr('R.attr.created_by != P.id'),                    // no self-approve
        expr('R.attr.amount <= P.attr.approval_limit'),        // within limit
        expr('R.attr.status == "submitted"'),                  // correct status
      ]),
    }),
  ],
})

export const pomFieldPolicy = fieldPolicy({
  resourceKind: "field:purchase_order",
  fieldDefinitions: [
    fieldDef({ name: "po_number",    type: "STRING",  sensitivity: "LOW" }),
    fieldDef({ name: "amount",       type: "NUMBER",  sensitivity: "HIGH" }),
    fieldDef({ name: "vendor_name",  type: "STRING",  sensitivity: "MEDIUM" }),
    fieldDef({ name: "internal_notes", type: "STRING", sensitivity: "CONFIDENTIAL" }),
    // ... every field exposed by the API
  ],
})
```

**Key insight:** The `custom_permissions` CEL expressions make policies **static** — what changes dynamically is the principal attributes loaded from UAM DB per request.

---

## 4. Request Authorization Flow

Step-by-step flow when a user makes an API request:

```
Browser: POST /admin/purchase-orders/po_123/approve
    │
    ▼
┌─ authorizationMiddleware ──────────────────────────────────────────┐
│                                                                    │
│  Step 1: Map route to resource                                     │
│  ─────────────────────────                                         │
│  ROUTE_RESOURCE_MAP["/admin/purchase-orders"] → "purchase_order"   │
│                                                                    │
│  Step 2: Map HTTP method + path to action                          │
│  ─────────────────────────────────────                             │
│  POST + path ends in "/approve" → action = "approve"               │
│  (POST without suffix → "create", GET → "read",                    │
│   PUT/PATCH → "update", DELETE → "delete")                         │
│                                                                    │
│  Step 3: Load principal context from UAM DB                        │
│  ──────────────────────────────────────────                        │
│  uamService.getUserPermissions(userId) returns:                    │
│    • roleNames: ["procurement_officer"]                            │
│    • customPermissions: { purchase_order: { read, create, approve }}│
│    • userAttributes: { department: "procurement" }                  │
│    • actionLimits: { purchase_order: { approve: { max_amount: 500k }}}│
│    • actionConditions: { purchase_order: { approve: {              │
│        require_same_department: true } } }                         │
│    • delegation: null (or active delegation info)                   │
│                                                                    │
│  Step 4: Load resource attributes (if entity ID in URL)            │
│  ─────────────────────────────────────────────────                 │
│  moduleService.retrievePurchaseOrder("po_123") returns:            │
│    • status: "submitted"                                           │
│    • amount: 250000                                                │
│    • created_by: "usr_456"                                         │
│    • department: "procurement"                                     │
│                                                                    │
│  Step 5: Call Cerbos                                               │
│  ───────────────────                                               │
│  cerbosService.checkPermissionWithContext({                         │
│    principal: {                                                    │
│      id: "usr_123",                                                │
│      roles: ["user"],                                              │
│      attr: {                                                       │
│        department: "procurement",                                  │
│        approval_limit: 500000,                                     │
│        custom_permissions: { purchase_order: { approve: true } },  │
│        custom_conditions: { ... },                                 │
│        delegation: null                                            │
│      }                                                             │
│    },                                                              │
│    resource: {                                                     │
│      kind: "purchase_order",                                       │
│      id: "po_123",                                                 │
│      attr: { status: "submitted", amount: 250000,                  │
│              created_by: "usr_456", department: "procurement" }     │
│    },                                                              │
│    action: "approve"                                               │
│  })                                                                │
│                                                                    │
│  Step 6: Evaluate result                                           │
│  ──────────────────────                                            │
│  Cerbos returns: { allowed: true/false, reason: "..." }            │
│                                                                    │
│  If DENY → 403 Forbidden with contextual reason                    │
│  If ALLOW → check app-layer conditions (require_notes, etc.)       │
│           → proceed to route handler                               │
│                                                                    │
│  Step 7: Log permission check                                      │
│  ─────────────────────────                                         │
│  uamService.logPermissionCheck({ ... })                            │
│  → PermissionAuditLog table                                        │
└────────────────────────────────────────────────────────────────────┘
```

---

## 5. User Permission Aggregation

When a user has multiple roles, the system computes an aggregate permission set:

```
User: Alice (usr_123)
Assigned roles: procurement_officer, senior_approver

Step 1: Load each role's RolePermission rows
─────────────────────────────────────────────
procurement_officer:
  { resource: "purchase_order", action: "read" }
  { resource: "purchase_order", action: "create" }
  { resource: "purchase_order", action: "submit" }
  { resource: "vendor", action: "read" }

senior_approver:
  { resource: "purchase_order", action: "read" }
  { resource: "purchase_order", action: "approve", conditions: { max_amount: 1000000 } }
  { resource: "invoice", action: "read" }
  { resource: "invoice", action: "approve" }

Step 2: Merge (most permissive wins)
────────────────────────────────────
customPermissions = {
  purchase_order: { read: true, create: true, submit: true, approve: true },
  vendor:         { read: true },
  invoice:        { read: true, approve: true },
}

Step 3: Merge action limits (highest limit wins)
─────────────────────────────────────────────────
actionLimits = {
  purchase_order: { approve: { max_amount: 1000000 } },
}

Step 4: Merge conditions (union of conditions)
──────────────────────────────────────────────
actionConditions = {
  purchase_order: { approve: { require_same_department: true } },
}
```

These are passed as `P.attr` (principal attributes) to Cerbos on every request.

---

## 6. Cerbos CEL Expression Reference

Cerbos uses **CEL (Common Expression Language)** to evaluate policy conditions. Here are the patterns used in this project:

### Basic permission check
```cel
has(P.attr.custom_permissions) &&
has(P.attr.custom_permissions.purchase_order) &&
P.attr.custom_permissions.purchase_order.read == true
```

### Self-action prevention (no self-approve)
```cel
R.attr.created_by != P.id
```

### Amount limit check
```cel
R.attr.amount <= P.attr.approval_limit
```

### Status constraint
```cel
R.attr.status == "submitted"
```

### Department matching
```cel
R.attr.department == P.attr.department
```

### Delegation check
```cel
has(P.attr.delegation) &&
P.attr.delegation.is_active == true &&
P.attr.delegation.resource_type == R.kind
```

### Combining conditions
```cel
// allOf — all must be true (AND)
allOf([
  expr('P.attr.custom_permissions.purchase_order.approve == true'),
  expr('R.attr.created_by != P.id'),
  expr('R.attr.amount <= P.attr.approval_limit'),
])

// anyOf — at least one must be true (OR)
anyOf([
  expr('P.attr.department == R.attr.department'),
  expr('P.attr.is_global_approver == true'),
])
```

### Variable reference
| Variable | Meaning |
|----------|---------|
| `P` | Principal (the user making the request) |
| `P.id` | User ID |
| `P.attr` | Principal attributes (from UAM DB) |
| `R` | Resource (the entity being accessed) |
| `R.id` | Resource ID (e.g., `po_123`) |
| `R.attr` | Resource attributes (loaded from DB) |
| `R.kind` | Resource kind (e.g., `purchase_order`) |

---

## 7. UAM → Cerbos Data Flow

The UAM database and Cerbos are **not independent systems** — they work together in a specific way:

```
┌──────────────────────────────────────────────────────────────┐
│                    Admin Dashboard                            │
│                                                              │
│  Roles Page → Admin sets permissions for "procurement_officer"│
│    ☑ purchase_order: read, create, submit                    │
│    ☑ vendor: read                                            │
│    ☐ invoice: (nothing checked)                              │
└──────────────────────┬───────────────────────────────────────┘
                       │
                       ▼
              PUT /admin/roles/:id
                       │
                       ▼
┌──────────────────────────────────────────────────────────────┐
│  uamService.setRolePermissions(roleId, permissions)          │
│                                                              │
│  1. DELETE existing RolePermission rows for this role         │
│  2. INSERT new RolePermission rows:                          │
│     { role_id, resource: "purchase_order", action: "read" }  │
│     { role_id, resource: "purchase_order", action: "create" }│
│     { role_id, resource: "purchase_order", action: "submit" }│
│     { role_id, resource: "vendor", action: "read" }          │
│                                                              │
│  3. Emit event: "role.permission_updated"                    │
│  4. Redis field permission cache invalidated                 │
└──────────────────────────────────────────────────────────────┘
                       │
                       │  ⚠ NO Cerbos policy change needed!
                       │  Policies use dynamic CEL that checks
                       │  P.attr.custom_permissions at runtime
                       │
                       ▼
┌──────────────────────────────────────────────────────────────┐
│  Next API request from user with this role:                   │
│                                                              │
│  authorizationMiddleware:                                     │
│    1. uamService.getUserPermissions(userId)                   │
│       → loads RolePermission rows → aggregates to:           │
│         { purchase_order: { read: true, create: true,        │
│           submit: true }, vendor: { read: true } }           │
│                                                              │
│    2. Passes as P.attr.custom_permissions to Cerbos           │
│                                                              │
│    3. Cerbos evaluates:                                       │
│       P.attr.custom_permissions.purchase_order.read == true   │
│       → ALLOW                                                │
│                                                              │
│       P.attr.custom_permissions.invoice.read == true          │
│       → DENY (invoice not in permissions, has() fails)       │
└──────────────────────────────────────────────────────────────┘
```

**Key insight:** Cerbos policies are **deployed once** via `npm run cerbos:seed`. What changes dynamically is the `custom_permissions` attribute passed to Cerbos on each request, loaded from the UAM database. This means:

- Adding a new **action** to an existing module → just toggle it in the Roles UI
- Adding a new **module** → requires new policy declaration + `cerbos:seed`
- Changing **who can do what** → just update role permissions in the UI

---

## 8. Field-Level Permissions

Field-level permissions control which fields a user can see or edit **within a record they already have resource-level access to**.

### Three permission levels

| Level | Behavior | Example |
|-------|----------|---------|
| `hidden` | Field removed from response entirely | Internal notes hidden from junior staff |
| `view` / `masked` | Field visible but possibly masked | Phone number shown as `•••••1234` |
| `edit` | Field included and editable | PO amount editable by procurement officer |

### Masking strategies

| Strategy | Input | Output |
|----------|-------|--------|
| `full` | `"John Smith"` | `"[REDACTED]"` |
| `partial` | `"+1-555-0123"` | `"•••••0123"` |
| `hash` | `"SSN-123-45-6789"` | `"a1b2c3..."` (SHA-256) |

### Field filtering flow

```
GET /admin/purchase-orders/po_123
           │
           ▼
    authorizationMiddleware → Cerbos check (resource-level) → ALLOW
           │
           ▼
    Route handler fetches PO from database
           │
           ▼
    fieldFilterMiddleware intercepts res.json()
           │
           ▼
    ┌─────────────────────────────────────────────────────────┐
    │  1. Check Redis cache                                    │
    │     Key: field_perms:{userId}:{roleIds}:{module}         │
    │                                                         │
    │  2. Cache HIT → use cached field permissions             │
    │     Cache MISS → batch Cerbos call:                      │
    │       Resource kind: "field:purchase_order"               │
    │       Actions: ["view", "edit", "view_masked"]           │
    │       One resource per field definition                   │
    │       → Cache result in Redis (TTL: 60s)                 │
    │                                                         │
    │  3. Apply permissions to each field in response:          │
    │     po_number:      "edit"   → include as-is             │
    │     amount:         "view"   → include, mark read-only   │
    │     vendor_name:    "view"   → include, mark read-only   │
    │     internal_notes: "hidden" → REMOVE from response      │
    │     contact_phone:  "masked" → apply partial masking     │
    │                                                         │
    │  4. Return filtered response with _field_permissions      │
    │     metadata attached                                    │
    └─────────────────────────────────────────────────────────┘
           │
           ▼
    Response: {
      purchase_order: {
        po_number: "PO-2026-001",
        amount: 250000,
        vendor_name: "ACME Corp",
        contact_phone: "•••••0123",
        // internal_notes is absent
      },
      _field_permissions: {
        po_number: "edit",
        amount: "view",
        vendor_name: "view",
        contact_phone: "masked",
      }
    }
```

### Field permission cache

- **Storage:** Redis with key pattern `field_perms:{userId}:{roleIds}:{module}`
- **TTL:** 60 seconds (configurable via `FIELD_PERM_CACHE_TTL` env var)
- **Invalidation:** Event-driven via MedusaJS event bus:
  - `role.permission_updated` → invalidate all caches
  - `role.updated` → invalidate all caches
  - `user.role_updated` → invalidate specific user's cache

### Fail-closed behavior

If the field filter middleware encounters an error (Cerbos down, Redis error), it returns **503** instead of leaking unfiltered data:

```typescript
} catch (error) {
  res.status(503)
  return originalJson({
    message: "Field-level authorization unavailable.",
    type: "service_unavailable",
  })
}
```

---

## 9. Frontend Permission Checks

The frontend has three layers, all reading from the same UAM DB data via `GET /admin/me/permissions`:

### Layer 1: Sidebar Filter (CSS injection)

```typescript
// sidebar-config.ts
// On login, fetches permissions and injects CSS to hide sidebar links
// for modules where the user has NO permissions at all.

Route mapping:
  "/purchase-orders" → "purchase_order"
  "/vendors"         → "vendor"
  "/contracts"       → "contract"
  "/roles"           → "role"
  "/audit"           → "role"

Logic:
  If user has ANY permission on "vendor" → show "/vendors" link
  If user has NO permissions on "invoice" → hide "/invoices" link
  If ALL modules in a category are hidden → hide category header too
```

### Layer 2: ModuleGate (page wrapper)

```typescript
// Wraps route page.tsx components
// If user navigates directly to /vendors (e.g., bookmark), shows "Access Denied"

<ModuleGate resource="vendor">
  <VendorListPage />
</ModuleGate>
```

### Layer 3: PermissionGate (inline actions)

```typescript
// Hides individual buttons/actions based on specific permission

<PermissionGate resource="purchase_order" action="create">
  <Button>Create Purchase Order</Button>
</PermissionGate>
```

**Important:** All three layers are UX-only. A tech-savvy user could bypass them. The real enforcement happens at the API level via `authorizationMiddleware`.

---

## 10. Cerbos Database Implementation

Cerbos runs as a Docker container with a PostgreSQL database backend for policy storage.

### Cerbos configuration

```yaml
# cerbos/config/cerbos.yaml
server:
  httpListenAddr: ":3592"
  adminAPI:
    enabled: true
    adminCredentials:
      username: cerbos
      passwordHash: "..."    # bcrypt hash

storage:
  driver: "postgres"
  postgres:
    url: "postgres://cerbos:cerbos@localhost:5432/cerbos?sslmode=disable"
    connPool:
      maxLifetime: 5m
      maxIdleConnections: 5
      maxOpenConnections: 10

audit:
  enabled: true
  backend: local
  local:
    storagePath: /audit
    retentionPeriod: 168h   # 7 days
```

### Database schema (Cerbos-managed)

Cerbos manages its own PostgreSQL database (`cerbos` DB, separate from Medusa's). Key tables:

```
cerbos DB (managed by Cerbos engine)
├── policy              — Serialized policy documents (JSON blobs)
├── policy_dependency   — Policy dependency graph
├── policy_ancestor     — Derived role ancestry
└── attr_schema_defs    — Schema definitions for validation

medusa DB (managed by MedusaJS)
├── mo_role                    — Role definitions
├── mo_role_permission         — Resource+action permission grants
├── mo_user_role               — User-role assignments
├── mo_user_attribute          — User context attributes
├── mo_field_definition        — Field metadata (module, name, type, sensitivity)
├── mo_role_field_permission   — Field-level permission overrides
├── mo_seniority_level         — Seniority tiers with approval limits
├── mo_approval_permission     — Action limits per role
├── mo_approval_delegation     — Temporary permission delegations
├── mo_permission_audit_log    — Permission check audit trail
├── mo_audit_log               — HTTP request audit trail
└── mo_field_access_log        — Field-level access audit trail
```

### Docker setup

```bash
# Start Cerbos with Docker
docker compose up -d cerbos    # any shell; cerbos has no compose profile

# The script runs:
docker run -d --name cerbos \
  -p 3592:3592 \
  -v ./cerbos/config:/config \
  -v ./cerbos/audit:/audit \
  ghcr.io/cerbos/cerbos:latest \
  server --config=/config/cerbos.yaml
```

### Admin API endpoints used

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/admin/policy` | PUT | Upsert a policy (used by `cerbos:seed`) |
| `/admin/policy` | GET | List all policies |
| `/api/check/resources` | POST | Check permissions (used by middleware) |
| `/api/check` | POST | Single resource permission check |

---

## 11. Derived Roles

Cerbos can compute roles dynamically based on the relationship between the principal and resource. These are declared in the policy and evaluated at check time.

### Examples in this project

```typescript
// Derived role: po_owner — user created this PO
derivedRole({
  name: "po_owner",
  parentRoles: ["user"],
  condition: expr('R.attr.created_by == P.id'),
})

// Derived role: department_member — user is in same department
derivedRole({
  name: "department_member",
  parentRoles: ["user"],
  condition: expr('R.attr.department == P.attr.department'),
})

// Derived role: delegated_approver — user has active delegation
derivedRole({
  name: "delegated_approver",
  parentRoles: ["user"],
  condition: expr(
    'has(P.attr.delegation) && ' +
    'P.attr.delegation.is_active == true && ' +
    'P.attr.delegation.resource_type == R.kind'
  ),
})
```

### How derived roles affect policy evaluation

```
Policy rule:
  actions: ["cancel"]
  effect: ALLOW
  derivedRoles: ["po_owner"]
  condition: expr('R.attr.status == "draft"')

Evaluation:
  1. Is user the po_owner? (R.attr.created_by == P.id)
     → Yes, derived role matches
  2. Is status "draft"?
     → Yes, condition passes
  3. Result: ALLOW
```

---

## 12. Worked Example

**Scenario:** Alice (procurement officer + senior approver) tries to approve a $250k PO created by Bob.

### Setup

```
Alice (usr_alice):
  Roles: procurement_officer, senior_approver
  Attributes: { department: "procurement", seniority_level: "senior" }

  procurement_officer grants: { purchase_order: { read, create, submit } }
  senior_approver grants:     { purchase_order: { read, approve },
                                 max_amount: 500000 }

  Aggregated custom_permissions:
    { purchase_order: { read: true, create: true, submit: true, approve: true } }
  Aggregated approval_limit: 500000

PO (po_456):
  status: "submitted"
  amount: 250000
  created_by: "usr_bob"
  department: "procurement"
```

### ALLOW scenario

```
POST /admin/purchase-orders/po_456/approve

authorizationMiddleware:
  resource = "purchase_order"
  action = "approve"

  Principal attrs:
    custom_permissions.purchase_order.approve = true  ✓
    approval_limit = 500000
    department = "procurement"

  Resource attrs:
    created_by = "usr_bob"  (≠ "usr_alice")
    amount = 250000
    status = "submitted"

Cerbos evaluation:
  ✓ P.attr.custom_permissions.purchase_order.approve == true
  ✓ R.attr.created_by != P.id  ("usr_bob" ≠ "usr_alice")
  ✓ R.attr.amount <= P.attr.approval_limit  (250000 ≤ 500000)
  ✓ R.attr.status == "submitted"

Result: ALLOW → route handler executes → PO approved
```

### DENY scenario: Self-approval

```
If Alice tries to approve her own PO (po_789, created_by: "usr_alice"):

Cerbos evaluation:
  ✓ P.attr.custom_permissions.purchase_order.approve == true
  ✗ R.attr.created_by != P.id  ("usr_alice" == "usr_alice")  ← FAILS

Result: DENY
Response: 403 { message: "Cannot approve your own purchase order" }
```

### DENY scenario: Amount exceeds limit

```
If Alice tries to approve a $750k PO:

Cerbos evaluation:
  ✓ P.attr.custom_permissions.purchase_order.approve == true
  ✓ R.attr.created_by != P.id
  ✗ R.attr.amount <= P.attr.approval_limit  (750000 > 500000)  ← FAILS

Result: DENY
Response: 403 { message: "Amount exceeds your approval limit of 500000" }
```

---

## 13. Key Files Reference

| File | Purpose |
|------|---------|
| `src/api/middlewares.ts` | Route-to-resource mapping, middleware registration |
| `@cortex/authz` | Policy builders (`resourcePolicy`, `fieldPolicy`, `fieldDef`, `expr`, `when`) **and** the types (`IModulePolicy`). Owned by cortex-core; imported directly. |
| `src/lib/cerbos/policy-registry.ts` | `MODULE_POLICIES` — register a new module's policy here |
| `@cortex/uam` | UAM service (permissions, roles, audit) — migrated out of this repo into cortex-core |
| `src/modules/uam/models/` | UAM data models (Role, RolePermission, UserRole, etc.) |
| `src/modules/<name>/policy/index.ts` | Per-module Cerbos policy declarations |
| `src/scripts/seed-cerbos-policies.ts` | Policy seeder script |
| `src/admin/sidebar-config.ts` | Frontend sidebar permission filtering |
| `src/admin/config/module-actions.ts` | Permission matrix UI definitions |
| `src/types/permissions.ts` | Permission TypeScript types |
| `cerbos/config/cerbos.yaml` | Cerbos server configuration |

---

## Related Documentation

- [Module Creation Guide](../modules/MODULE-CREATION-GUIDE.md) — How to add a new module with full authorization
- [Adding Modules to Permissions](ADDING_MODULES.md) — Permission matrix registration
- [Field-Level Auth](FIELD-LEVEL-AUTH.md) — Detailed field permission guide
- [Roles](ROLES.md) — Role management and configuration
- [Action Limits](ACTION_LIMITS.md) — Approval limits and conditions
- [Audit Trail](AUDIT_TRAIL.md) — Audit logging details
- [Cerbos Guide](../CERBOS.md) — Cerbos setup and troubleshooting
