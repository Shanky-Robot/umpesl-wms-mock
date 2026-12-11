# Cerbos Authorization System

## What is Cerbos?

Cerbos is a **separate process** that runs on your machine alongside the Medusa server. Think of it like how you run PostgreSQL or Redis — it's an independent service that listens on its own port.

- **Medusa** runs on `http://localhost:9000` (your API + admin dashboard)
- **Cerbos** runs on `http://localhost:3592` (the authorization engine)

When a user does something in the admin dashboard (e.g., tries to approve a purchase order), the Medusa middleware makes an HTTP call to Cerbos at `localhost:3592`, asking "is this user allowed to do this?". Cerbos checks its policies (stored in PostgreSQL) and responds with allow or deny.

```
                        Your machine (localhost)
                ┌──────────────────────────────────────┐
                │                                      │
 Browser ──────>│  Medusa API (:9000)                  │
                │       │                              │
                │       │ "Can user X approve PO Y?"   │
                │       v                              │
                │  Cerbos PDP (:3592)                  │
                │       │                              │
                │       │ checks policies (PostgreSQL) │
                │       v                              │
                │  ALLOW or DENY                       │
                │                                      │
                └──────────────────────────────────────┘
```

**You need both running.** If Cerbos is not running, all protected routes will return `403 Forbidden` (or `503 Service Unavailable`).

---

## Prerequisites

Before setting up Cerbos, ensure the following are installed and running:

| Prerequisite | How to verify | Install from |
|---|---|---|
| **Docker Desktop** | `docker --version` | https://www.docker.com/products/docker-desktop/ |
| **PostgreSQL** | `psql --version` | https://www.postgresql.org/download/ |
| **Node.js** | `node --version` | https://nodejs.org |

> **Docker Desktop** must be open and showing "Docker is running" (green icon) before any Cerbos commands will work.

---

## Quick Start

Cerbos is a **Docker Compose service with no profile**, so it starts
automatically with the rest of the stack — there is no separate setup or start
command to run:

```bash
docker compose up -d          # brings up postgres, redis, cerbos, mailhog
pnpm cerbos:seed              # load the policies (after a successful build)
```

Verify it is serving:

```bash
curl http://localhost:3592/_cerbos/health     # {"status":"SERVING"}
```

> **The `pnpm cerbos:setup` / `cerbos:start` scripts described in older versions
> of this guide no longer exist**, and neither do `cerbos/setup-cerbos.*` or
> `cerbos/start-cerbos.*`. Compose owns the container lifecycle now, and the
> schema is created by `cerbos/init-schema.sql` against the database named in
> `CERBOS_DB_URL`. The only Cerbos script still in `package.json` is
> `cerbos:seed`.

### Configuring the policy store

Cerbos reads `CERBOS_DB_URL` verbatim (see `cerbos/config/cerbos.yaml`), so
either layout works — pick one and keep `.env` consistent:

| Layout | `CERBOS_DB_URL` |
|---|---|
| Separate `cerbos` database | `postgres://…@host.docker.internal:5432/cerbos?sslmode=disable` |
| `cerbos` schema inside the app DB | `postgres://…@host.docker.internal:5432/medusa-v2?sslmode=disable&search_path=cerbos` |

Use `host.docker.internal`, not `localhost` — inside the container `localhost`
is the container itself. Note this address reaches Postgres on the **host**, so
the port here is the host-side one your Postgres actually listens on (commonly
5432 for a locally-installed server, or 5433 if you are pointing it at the
compose Postgres published on 5433).

You also need the Admin API credentials in `.env`:

```env
CERBOS_ENDPOINT=http://localhost:3592
CERBOS_ADMIN_USER=cerbos
CERBOS_ADMIN_PASSWORD=<your choice>
CERBOS_ADMIN_PASSWORD_HASH=<base64 of a bcrypt $2y$ hash of that password>
```

Generate the hash (Cerbos requires it base64-encoded). Replace
`YOUR_PASSWORD` with the value you put in `CERBOS_ADMIN_PASSWORD`:

**bash / Git Bash / WSL**
```bash
docker run --rm httpd:alpine htpasswd -nbB cerbos 'YOUR_PASSWORD'   | cut -d: -f2 | tr -d '
' | base64 -w0
```

**PowerShell**
```powershell
$raw  = docker run --rm httpd:alpine htpasswd -nbB cerbos 'YOUR_PASSWORD'
$hash = ($raw -split ':', 2)[1].Trim()
[Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($hash))
```

**Command Prompt** — cmd has no string-splitting or base64 built in, so run the
whole thing inside the container:
```bat
docker run --rm httpd:alpine sh -c "htpasswd -nbB cerbos 'YOUR_PASSWORD' | cut -d: -f2 | tr -d '
' | base64 -w0"
```

---

## Seeding Policies

With Cerbos running, load the authorization policies into the database:

```bash
pnpm cerbos:seed
```

> **Important:** This requires a successful `pnpm exec medusa build` first. If the build hasn't been run yet, the seed script will fail with "Could not resolve UAM service from container."

Expected output:
```
[Seeder] Cerbos is healthy — starting policy seed...

[Seeder] Seeding derived roles...
  ✓ pom_derived_roles

[Seeder] Seeding platform field policy...
  ✓ field:platform

[Seeder] Module: purchase_order
  ✓ Resource policy:  purchase_order
  ✓ Field policy:     field:purchase_order
  ✓ Field definitions: 15 fields → module "purchase_order"
  ✓ Cache invalidated: purchase_order

[Seeder] Module: contract
  ...
[Seeder] Module: vendor
  ...
[Seeder] Module: user
  ...
[Seeder] Module: document
  ...

[Seeder] Done. N policies now in Cerbos DB.
```

The seed operation is **idempotent** — run it as many times as you like. It upserts (creates or replaces) policies via the Cerbos Admin API.

---

## Start Medusa

In a second terminal:
```bash
pnpm dev
```

Now both services are running and the dashboard is fully functional with authorization.

### Summary: Two Terminals

```
┌─── Terminal 1 ─────────────────────────────────────┐
│ > docker compose up -d cerbos                      │
│ Starting Cerbos PDP via Docker...                  │
│   HTTP: http://localhost:3592                      │
│   Storage: postgres (DB-backed)                    │
│   (keeps running in Docker, don't close)           │
└────────────────────────────────────────────────────┘

┌─── Terminal 2 ─────────────────────────────────────┐
│ > pnpm dev                                      │
│ Medusa server running on :9000                     │
│   (keeps running, don't close)                     │
└────────────────────────────────────────────────────┘
```

---

## Daily Workflow

After the one-time setup, your daily workflow is:

```bash
# Terminal 1: Start Cerbos (leave running)
docker compose up -d cerbos

# Terminal 2: Start Medusa (leave running)
pnpm dev
```

Only re-run `pnpm cerbos:seed` if you've changed any policy files under `src/modules/*/policy/`.

---

## Stopping Cerbos

**Option A:** Press `Ctrl+C` in the Cerbos terminal.

**Option B:** From any terminal:
```powershell
docker compose stop cerbos
```

This runs `docker rm -f cerbos-pdp` which stops and removes the container. The container is stateless — your policies live in the PostgreSQL database, and audit logs live on disk in `cerbos/audit/`.

### Restarting Cerbos

Run `docker compose up -d --force-recreate cerbos`. Compose replaces the existing container rather than colliding with it.

---

## Manual Setup (Alternative)

Compose handles the container, but the policy store and Admin API credentials
are yours to create. These are the same steps the Quick Start summarises, spelled
out:

**1. Create the cerbos schema in your Medusa database:**
```bash
psql -U postgres -h localhost -p 5433 -d medusa-v2 -f cerbos/init-schema.sql
```

**2. Generate a bcrypt password hash** using Docker's `htpasswd` (produces the `$2y$` format Cerbos requires):
```bash
docker run --rm httpd:2-alpine htpasswd -nbBC 10 "" "cerbosAdmin123" | tr -d ':\n'
```

**3. Base64-encode the hash:**
```bash
echo -n '$2y$10$...' | base64
```

> Cerbos requires the bcrypt hash to be **base64-encoded**. The raw bcrypt hash will not work.

> **Important:** Use `htpasswd` (via Docker) to generate the hash. Hashes from `bcryptjs` use the `$2b$` prefix which is **incompatible** with Cerbos's Go bcrypt implementation. Cerbos expects the `$2y$` prefix produced by `htpasswd`.

**4. Add these variables to `.env`:**
```env
CERBOS_ENDPOINT=http://localhost:3592
CERBOS_DB_URL=postgres://postgres:YOUR_PG_PASSWORD@host.docker.internal:5432/medusa-v2?sslmode=disable&search_path=cerbos
CERBOS_ADMIN_USER=cerbos
CERBOS_ADMIN_PASSWORD=cerbosAdmin123
CERBOS_ADMIN_PASSWORD_HASH=PASTE_THE_BASE64_ENCODED_HASH_HERE
```

**5. Start it:**
```bash
docker compose up -d cerbos
```
Compose pulls `ghcr.io/cerbos/cerbos:0.51.0` on first run — no separate
`docker pull` needed.

---

## Environment Variables Reference

| Variable | Required | Description |
|---|---|---|
| `CERBOS_ENDPOINT` | Yes | URL of the Cerbos PDP (default: `http://localhost:3592`) |
| `CERBOS_DB_URL` | Yes | PostgreSQL connection string for Cerbos policy storage. Must use `host.docker.internal` (not `localhost`) so Docker can reach the host. |
| `CERBOS_ADMIN_USER` | Yes | Username for the Cerbos Admin API (used by `cerbos.yaml` and the seed script) |
| `CERBOS_ADMIN_PASSWORD` | Yes | Plaintext password for the Cerbos Admin API (used by the seed script for HTTP Basic Auth) |
| `CERBOS_ADMIN_PASSWORD_HASH` | Yes | Base64-encoded bcrypt (`$2y$`) hash of `CERBOS_ADMIN_PASSWORD` (used by `cerbos.yaml` for credential verification) |
| `SEED_CERBOS` | No | Container entrypoint seeds policies on every start unless this is `false` (`docker/entrypoint.sh`). There is no in-process auto-seed: Medusa v2 does not run `src/loaders/*` |

---

## pnpm Scripts Reference

| Command | What it does |
|---|---|
| `docker compose up -d cerbos` | Start Cerbos (it also starts with a plain `docker compose up -d`) |
| `docker compose restart cerbos` | Restart after a config change |
| `docker compose stop cerbos` | Stop it |
| `pnpm cerbos:seed` | Seed all TypeScript policies into the Cerbos database |
| `pnpm check:policies` | CI guard — verify all modules have `policy/index.ts` |

---

## Directory Structure

```
cerbos/
├── config/
│   └── cerbos.yaml                 # Server configuration (ports, storage, admin API, audit)
├── audit/                          # Runtime audit logs (git-ignored, 30-day retention)
└── init-schema.sql                 # PostgreSQL schema for Cerbos policy storage

# The policy ENGINE now lives in the @cortex/authz package, NOT in this repo:
#   the builders (resourcePolicy / fieldPolicy / fieldDef / rule / expr / when),
#   the TypeScript -> Admin API transformer, CerbosPolicySeeder, CerbosService,
#   the field-auth service and the authorization middleware.
# cortex-base keeps only the policy DECLARATIONS and the wiring below.

src/
├── lib/cerbos/
│   ├── policy-registry.ts          # MODULE_POLICIES - single source of truth; register new modules here
│   └── platform-policies.ts        # Base field policy (sensitivity-based access rules)
├── services/
│   ├── cerbos.ts                   # Thin app-side wrapper over @cortex/authz
│   └── authorization/
│       └── cerbos-field-auth.service.ts  # Field-level authorization + data masking
├── loaders/
│   ├── cerbos-field-provider.ts    # Wires UAM DB as field definition provider at startup
│   └── cerbos-policy-guard.ts      # Warns about missing policy declarations + optional auto-seed
├── scripts/
│   └── seed-cerbos-policies.ts     # Policy seeder entry point (pnpm cerbos:seed)
├── policies/                       # Declarations for resources with no module of their own
│   ├── notification-registry.ts
│   ├── notification-saved-view.ts
│   └── notification-user-state.ts
└── modules/
    ├── pom/policy/index.ts         # Purchase Order, Contract, Vendor policies + derived roles
    ├── document-vault/policy/      # Document policies
    └── notification-*/policy/      # Notification config + preferences
```

---

## Configuration

### `cerbos/config/cerbos.yaml`

```yaml
server:
  httpListenAddr: ":3592"
  grpcListenAddr: ":3593"
  adminAPI:
    enabled: true
    adminCredentials:
      username: "${CERBOS_ADMIN_USER}"
      passwordHash: "${CERBOS_ADMIN_PASSWORD_HASH}"

storage:
  driver: postgres
  postgres:
    url: "${CERBOS_DB_URL}"

audit:
  enabled: true
  accessLogsEnabled: true
  decisionLogsEnabled: true
  backend: local
  local:
    storagePath: ./audit
    retentionPeriod: 720h    # 30 days

engine:
  defaultPolicyVersion: "default"
```

Key points:
- **Storage is PostgreSQL-backed** — policies are stored in the `cerbos` schema of the Medusa database, not as YAML files on disk. The seed script pushes policies via the Admin API.
- **Admin API** — enabled with credentials from `.env`. Required for the seed script to push policies.
- **Environment variable interpolation** — Cerbos substitutes `${VAR}` from environment variables passed into the Docker container.
- **Audit logs** — written to `cerbos/audit/` on disk (mounted into the container). Retained for 30 days.

### `cerbos/init-schema.sql`

Creates the 5 tables Cerbos needs for PostgreSQL-backed storage:

| Table | Purpose |
|---|---|
| `policy` | Stores policy documents (JSON) |
| `policy_dependency` | Tracks dependencies between policies |
| `policy_ancestor` | Tracks policy ancestry |
| `policy_revision` | Audit history of policy changes |
| `attr_schema_defs` | Attribute schema definitions |

Apply this schema yourself with `psql` (step 1 of Manual Setup). All tables use `IF NOT EXISTS`, so it is safe to re-run.

---

## How Authorization Works

### 1. Middleware Intercepts Requests

The authorization middleware (`src/api/middlewares.ts`) runs on all protected routes:

| Route Pattern | Cerbos Resource |
|---|---|
| `/admin/purchase-orders*` | `purchase_order` |
| `/admin/vendors*` | `vendor` |
| `/admin/contracts*` | `contract` |
| `/admin/roles*` | `role` |
| `/admin/documents*` | `document` |

The middleware determines the **action** from the HTTP method and URL:

| HTTP Method | Default Action |
|---|---|
| GET | `read` |
| POST | `create` |
| PUT/PATCH | `update` |
| DELETE | `delete` |

URL suffixes override the default: `/approve` → `approve`, `/submit` → `submit`, `/cancel` → `cancel`, etc.

### 2. Middleware Loads Context

For each request, the middleware loads (in parallel):
1. **User's role names** — From the UAM module (e.g., `["user"]`)
2. **User attributes** — Department, seniority level, approval limit, cross-department flag
3. **Custom permissions** — Aggregated from all assigned roles (e.g., `{ purchase_order: { read: true, create: true } }`)
4. **Active delegation** — If someone delegated their approval authority to this user
5. **Per-action limits** — Conditions grouped by action for the target resource (e.g., `{ submit: { max_amount: 100000 } }`)
6. **Resource attributes** — For existing resources: status, amount, creator, department

### 3. Cerbos Evaluates the Policy

All context is sent to Cerbos in a single `checkResource` call:

```
Principal:
  id: "user_abc123"
  roles: ["user"]
  attr:
    department: "procurement"
    seniority_level: "manager"
    approval_limit: 500000
    custom_permissions:
      purchase_order:
        read: true
        create: true
        approve: true
    custom_conditions:
      action_limits:
        submit:
          max_amount: 100000

Resource:
  kind: "purchase_order"
  id: "po_xyz789"
  attr:
    status: "submitted"
    amount: 250000
    created_by: "user_def456"
    department: "procurement"
```

Cerbos evaluates this against the `purchase_order` resource policy and returns `ALLOW` or `DENY`.

### 4. Result is Logged and Enforced

- **Allowed** → Request proceeds to the route handler
- **Denied** → Returns `403` with a human-readable reason (e.g., "The amount exceeds your approval limit")
- **Every decision** is logged to `mo_permission_audit_log` (viewable at `/admin/audit`)

---

## TypeScript-First Policies

All policies are defined in **TypeScript** under `src/modules/*/policy/index.ts`, not as YAML files. This gives you:

- **Type safety** — The compiler catches policy errors before deployment
- **Code reuse** — Shared builders, constants, and field definitions
- **Single source of truth** — Field definitions used by both Cerbos (access rules) and UAM (field management UI)

### Policy Architecture

Each module's `policy/index.ts` exports:

```typescript
// src/modules/pom/policy/index.ts

export const pomDerivedRoles = derivedRoles("pom_derived_roles", [
  derivedRole("po_owner", ...),
  derivedRole("po_department_member", ...),
  // ...
])

export const purchaseOrderPolicy = resourcePolicy({
  resourceKind: "purchase_order",
  derivedRolesImports: ["pom_derived_roles"],
  rules: [ ... ],
  fieldDefinitions: [ ... ],
  fieldPolicy: fieldPolicy("field:purchase_order", [ ... ]),
})
```

Each `IModulePolicy` contains:
- **Resource policy** — Who can do what (CRUD + custom actions like approve/submit)
- **Field definitions** — Metadata for each field (sensitivity, category, mask config)
- **Field policy** — Field-level access rules (who can see/edit each field)

### Derived Roles

Derived roles are computed at evaluation time based on user-resource relationships:

| Derived Role | Condition |
|---|---|
| `po_owner` | User created the PO (`P.id == R.attr.created_by`) |
| `po_department_member` | User is in the same department as the PO |
| `po_assigned_approver` | User is in the PO's approver list |
| `po_approver` | User's approval limit covers the PO amount |
| `department_manager` | User is a manager/director in the PO's department |
| `delegated_approver` | User has an active approval delegation |
| `contract_manager` | User manages the contract |

### Resource Policy Highlights (Purchase Order)

| Action | Key Conditions |
|---|---|
| `read` | Has `purchase_order.read` permission, OR is the PO owner |
| `create` | Has `purchase_order.create` permission |
| `update` | Has permission + PO must be `draft` + same department (or cross-dept flag) |
| `delete` | Has permission + PO must be `draft` + must be creator or manager/director |
| `submit` | Has permission + PO must be `draft` + must be creator + amount within submit limit |
| `approve` | Has permission + PO must be `submitted` + cannot be creator + amount within approval limit + same department (or cross-dept) |
| `reject` | Same conditions as approve (without amount check) |
| `cancel` | Has permission + PO not in terminal status + same department |

#### Self-Approval Prevention

The approve rule includes `R.attr.created_by != P.id` — a user can never approve their own purchase order.

#### Amount-Based Limits

Two types of amount limits are enforced:

1. **Approval limit** — Set on the role level (`approval_limit` field). Checked via `R.attr.amount <= P.attr.approval_limit`.
2. **Per-action limits** — Set on individual role permissions (stored in `conditions` JSON). For example, a role might allow submitting POs up to 100,000 but approving only up to 50,000. Checked via `R.attr.amount <= P.attr.custom_conditions.action_limits.submit.max_amount`.

#### Delegation

Users can delegate their approval authority temporarily. A delegated approver can approve POs up to the delegation's `max_amount`, even without the `approve` permission on their own role.

### Field-Level Access

Each field has a sensitivity level that determines default visibility:

| Sensitivity | Who can see it |
|---|---|
| `public` | All authenticated users |
| `internal` | Authenticated users |
| `confidential` | Managers and above |
| `restricted` | Admin and specific roles only |

Field access levels (from most to least permissive):
- `edit` — Field is readable and editable
- `view` — Field is readable, not editable
- `masked` — Field shown with masked value (e.g., `**** 1234`)
- `hidden` — Field is not visible at all

Masking types:
- `full` — All characters replaced (e.g., `**********`)
- `partial` — Show last N characters (e.g., `**** 1234`)
- `hash` — Show hash of the value

---

## CerbosService (`src/services/cerbos.ts`)

The `CerbosService` class wraps the `@cerbos/http` client and provides these methods:

| Method | Purpose |
|---|---|
| `checkPermissionWithContext()` | Main method used by the middleware. Embeds permissions, conditions, and delegation into principal attributes. |
| `checkPermission()` | Simpler variant without custom context embedding. |
| `getAllowedActions()` | Returns all allowed actions for a user on a specific resource (used for UI button visibility). |
| `batchCheckPermissions()` | Check multiple resources in a single call (used for list views). |
| `isHealthy()` | Health check — returns `true` if Cerbos is reachable. |

The service reads `CERBOS_ENDPOINT` from environment variables, defaulting to `http://localhost:3592`.

### How Custom Data Reaches Policies

Since the `@cerbos/http` client doesn't support arbitrary `auxData`, custom data is embedded into **principal attributes**:

| Principal Attribute | Source | Accessed in Policy |
|---|---|---|
| `P.attr.department` | UAM user attributes | `P.attr.department` |
| `P.attr.approval_limit` | Highest across all roles | `P.attr.approval_limit` |
| `P.attr.custom_permissions` | Aggregated role permissions | `P.attr.custom_permissions.purchase_order.read` |
| `P.attr.custom_conditions.action_limits` | Per-action limits from role permissions | `P.attr.custom_conditions.action_limits.submit.max_amount` |
| `P.attr.delegation` | Active delegation info | `P.attr.delegation.is_active` |

---

## Writing New Policies

### Adding a New Module Policy

1. **Create the policy file** at `src/modules/<module>/policy/index.ts`:

```typescript
import { resourcePolicy, fieldPolicy, fieldDef } from "@cortex/authz"
import type { IModulePolicy } from "@cortex/authz"

export const myResourcePolicy: IModulePolicy = resourcePolicy({
  resourceKind: "my_resource",
  version: "default",
  derivedRolesImports: ["pom_derived_roles"],
  rules: [
    // Super admin gets full access
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    // Dynamic permission check — reads the principal's custom_permissions
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr:
            "has(P.attr.custom_permissions) && " +
            "has(P.attr.custom_permissions.my_resource) && " +
            "P.attr.custom_permissions.my_resource.read == true",
        },
      },
    },
  ],
  fieldDefinitions: [
    fieldDef({
      fieldName: "name",
      displayName: "Name",
      category: "basic_info",
      sensitivity: "public",
      editable: true,
    }),
  ],
  fieldPolicy: fieldPolicy("field:my_resource", [
    // ... field access rules
  ]),
})
```

> **Note the `dynamic_*` rules.** Every resource needs them. A role that grants
> `my_resource:read` stores that grant in the principal's `custom_permissions`,
> and *only* a rule matching on `P.attr.custom_permissions.*` will honour it. A
> policy that is just a module-default re-export without these rules silently
> denies everyone whose access comes from a role — this has bitten the
> `document` resource before. Copy the pattern from an existing module rather
> than writing it fresh.

2. **Register the policy in the policy registry** (`src/lib/cerbos/policy-registry.ts`) — *not* in the seed script, which now imports from here:

```typescript
import { myResourcePolicy } from "../../modules/my_module/policy"

export const MODULE_POLICIES: SeedEntry[] = [
  // ... existing entries
  { policy: myResourcePolicy, fieldDefModule: "my_resource" },
]
```

This one file is the single source of truth. The seeder reads it, and so does
the `/admin/cerbos-resources` route — so appending here also makes the new
resource and its actions appear in the admin UI (the notification "Required
access" dropdown, permission-matrix surfaces) with no further wiring.

Two things it deliberately does *not* cover: derived roles (seeded before
resource policies) and standalone/platform field policies, which don't fit the
`SeedEntry` shape and are seeded outside the modules loop.

3. **Add the route-to-resource mapping** in `src/api/middlewares.ts`:

```typescript
const ROUTE_RESOURCE_MAP: Record<string, string> = {
  // ... existing entries
  "/admin/my-resource": "my_resource",
}
```

4. **Register the middleware** for the new route:

```typescript
export default defineMiddlewares({
  routes: [
    // ... existing routes
    {
      matcher: "/admin/my-resource*",
      middlewares: [authorizationMiddleware],
    },
  ],
})
```

5. **Re-seed policies:**
```bash
pnpm exec medusa build
pnpm cerbos:seed
```

6. **Add the resource** to `src/admin/components/permission-matrix.tsx` RESOURCES array so it appears in the role management UI.

### Policy Testing

Cerbos supports built-in policy testing. Tests live in `cerbos/tests/`:

```powershell
pnpm cerbos:test
```

This runs `cerbos compile` inside a temporary Docker container — no local installation needed.

---

## Loaders (Startup Integration)

Two loaders run automatically when Medusa starts:

> ⚠️ Medusa v2 does **not** execute `src/loaders/*`. The two loaders below
> never run at startup; what replaced each is noted.

### `cerbos-policy-guard.ts` (never runs)

- Intended to warn about modules with a `service.ts` but no `policy/index.ts`.
  That check runs in CI instead: `pnpm check:policies` in `release.yml`.
- Intended to auto-seed on startup. Seeding is done by `docker/entrypoint.sh`
  on every container start (`SEED_CERBOS`, default `true`); locally run
  `pnpm cerbos:seed`.

### `cerbos-field-provider.ts` (never runs)

- Wires the UAM field catalogue into field-level authorization. This now
  happens lazily in the field middlewares (`ensureUamFieldDefinitionProvider`).
- Converts UAM DB rows to `FieldDefinition` objects used by the field auth service

---

## Audit Trail

### Application-Level Audit (Database)

Every permission check is logged to the `mo_permission_audit_log` table by the authorization middleware. This is the primary audit source, accessible via:

- **Admin UI**: `/admin/audit` — filterable table with summary stats and CSV/JSON export
- **API endpoints**:
  - `GET /admin/audit` — Paginated list with filters (actor_id, resource_type, action, decision, date range)
  - `GET /admin/audit/summary` — Summary stats (total, allowed, denied, resource types, unique actors)
  - `GET /admin/audit/users/:id` — User-specific trail with stats
  - `GET /admin/audit/entities/:kind/:id` — Entity-specific trail
  - `GET /admin/audit/export?format=csv|json` — Bulk export

Each audit log entry records:
- Who (actor_id, roles, department)
- What (action, resource_type, resource_id)
- Context (resource attributes, principal attributes, conditions evaluated)
- Decision (ALLOW/DENY + denial reason)
- Metadata (IP address, user agent, timestamp)

### Cerbos-Level Audit (File-Based)

Cerbos also writes its own decision logs to `cerbos/audit/`. These are lower-level and contain the raw Cerbos request/response. They are retained for 30 days (configurable via `retentionPeriod` in `cerbos.yaml`). These files are git-ignored.

---

## Troubleshooting

### Manual setup steps fail

**"psql not found"** — PostgreSQL client tools aren't on your PATH. On Windows, add `C:\Program Files\PostgreSQL\<version>\bin` to your system PATH.

**"Docker not found"** — Install Docker Desktop and ensure it's running.

**"Cannot connect to PostgreSQL"** — Check that PostgreSQL is running and the credentials are correct. On Windows, check the service is started: `Get-Service postgresql*`.

**"Failed to generate bcrypt hash"** — Docker must be running: the hash is generated by `docker run httpd:2-alpine htpasswd` (see Quick Start), because `htpasswd` is not available natively on Windows.

### Docker Desktop Not Running

If you see `error during connect: ... Is the docker daemon running?`:
1. Open Docker Desktop from the Start menu
2. Wait until the bottom-left shows "Docker is running" (green)
3. Try the command again

### Cerbos exits immediately / "Missing required environment variables"

Cerbos needs `CERBOS_DB_URL`, `CERBOS_ADMIN_USER` and `CERBOS_ADMIN_PASSWORD_HASH`
in `.env`. Check what compose actually passed in, then fill the gaps:
```bash
# bash / Git Bash / WSL
docker compose config | grep -i cerbos
docker compose logs cerbos --tail 40
```

### Cerbos fails with "image not found"

Pull the image manually:
```powershell
docker pull ghcr.io/cerbos/cerbos:0.51.0
```

### Cerbos Container Starts but Exits Immediately

Usually a configuration or database connectivity error. Check the container logs:
```powershell
docker logs cerbos-pdp
```

Common causes:
- **"failed to base64 decode admin passwordHash"** — `CERBOS_ADMIN_PASSWORD_HASH` must be the *base64 encoding* of the bcrypt hash, not the raw `$2y$...` string. Regenerate it (see Quick Start) and `docker compose restart cerbos`.
- **"unknown storage driver"** — Check `cerbos/config/cerbos.yaml` uses `driver: postgres` (not `driver: db`).
- **"failed to connect to database"** — Check `CERBOS_DB_URL` uses `host.docker.internal` (not `localhost`).
- **"schema check failed"** — Run the schema: `psql -U postgres -d cerbos -f cerbos/init-schema.sql`

### `cerbos:seed` Fails with "authentication failed"

The password hash in `.env` doesn't match the plaintext password. The most common cause is that the hash was generated from a different password, or was generated with `bcryptjs` (which produces `$2b$` hashes instead of the `$2y$` format Cerbos requires).

Fix: regenerate the hash so CERBOS_ADMIN_PASSWORD and CERBOS_ADMIN_PASSWORD_HASH describe the same password (see Quick Start), then `docker compose restart cerbos`.

### `cerbos:seed` Fails with "Could not resolve UAM service"

The Medusa project needs to be built first:
```bash
pnpm exec medusa build
```
Then retry `pnpm cerbos:seed`.

### Port 3592 Already in Use

```powershell
# Check if an old container is still running
docker ps -a --filter name=cerbos-pdp

# Stop and remove it
docker compose stop cerbos

# Then start fresh
docker compose up -d cerbos
```

If it's not a Docker container:
```powershell
netstat -ano | findstr :3592
taskkill /PID 12345 /F   # replace with the actual PID
```

### 403 Errors on All Requests

**Check 1: Is Cerbos running?**
```powershell
curl http://localhost:3592/_cerbos/health
```
You should see `{"status":"SERVING"}`. If this fails, start Cerbos with `docker compose up -d cerbos`.

**Check 2: Have policies been seeded?**
If you see 403s after a fresh setup, run `pnpm cerbos:seed`.

**Check 3: Does the user have roles?**
Users without any assigned roles default to `["user"]`, but they still need permissions configured on at least one role. Assign a role at `/admin/user-roles`.

**Check 4: Does the role have the right permissions?**
Check the user's effective permissions at `/admin/users/:id/permissions`. Make sure the relevant resource + action is enabled.

### Policy Changes Not Taking Effect

Since policies are DB-backed (not file-watched), you must re-seed after changing any `policy/index.ts`:

```bash
pnpm cerbos:seed
```

No Cerbos restart is needed — the new policies take effect immediately after seeding.

### Debugging a Specific Decision

1. Go to `/admin/audit` in the dashboard — filter by user and resource
2. The `conditions_evaluated` column shows what data was sent to Cerbos
3. The `denial_reason` column shows why the request was denied
4. For raw Cerbos-level logs, check the files in `cerbos/audit/`
