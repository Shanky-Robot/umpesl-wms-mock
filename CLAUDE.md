# CLAUDE.md - Cortex

## Project Overview

This is **Cortex** — a naval/defense procurement and logistics platform built on MedusaJS v2. It consists of 20 interconnected modules handling procurement, finance, compliance, logistics, vendor management, and more.

### Core Technologies

- **Backend Framework**: MedusaJS v2
- **Authorization**: Cerbos (Policy-Based Access Control, database-backed policies)
- **Database**: PostgreSQL (via MedusaJS)
- **Language**: TypeScript
- **Package Manager**: pnpm (via corepack — run `corepack enable` once)
- **Admin Dashboard**: Modified `@medusajs/dashboard` (published to private Verdaccio registry)

---

## Documentation

**All detailed documentation lives in `docs/`.** Start with [docs/INDEX.md](docs/INDEX.md) for navigation. The authoritative system overview, module status, contributing rules, and commit conventions live in [docs/README.md](docs/README.md) — when this file and `docs/README.md` disagree, `docs/README.md` wins.

### Key Docs by Task

| I need to...                           | Go to                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| **Read the authoritative system overview** | [docs/README.md](docs/README.md)                                                   |
| **Create a new module (full workflow)**  | [Module Creation Guide](docs/modules/MODULE-CREATION-GUIDE.md)                         |
| Add a module to the permission system  | [Adding Modules](docs/permissions/ADDING_MODULES.md)                                   |
| Set up or troubleshoot Cerbos          | [Cerbos Guide](docs/CERBOS.md)                                                        |
| Understand field-level authorization   | [Field-Level Auth](docs/permissions/FIELD-LEVEL-AUTH.md)                               |
| Create roles / set approval limits     | [Roles](docs/permissions/ROLES.md) / [Action Limits](docs/permissions/ACTION_LIMITS.md)|
| Configure the admin sidebar            | [Sidebar Config](docs/SIDEBAR-CONFIG.md)                                               |
| Invite users with pre-assigned roles   | [Invitations](docs/INVITATIONS.md)                                                     |
| View or export audit logs              | [Audit Trail](docs/permissions/AUDIT_TRAIL.md)                                         |
| Understand the POM module (reference)  | [POM Module](docs/POM-MODULE.md)                                                       |
| Understand system modification patterns| [Modification Guide](docs/MODIFICATION-GUIDE.md)                                       |

### External References

| Topic                      | URL                                                          |
| -------------------------- | ------------------------------------------------------------ |
| MedusaJS Docs              | https://docs.medusajs.com/                                   |
| Modules (Custom)           | https://docs.medusajs.com/learn/fundamentals/modules         |
| Data Models (DML)          | https://docs.medusajs.com/learn/fundamentals/data-models     |
| Workflows                  | https://docs.medusajs.com/learn/fundamentals/workflows       |
| API Routes                 | https://docs.medusajs.com/learn/fundamentals/api-routes      |
| Module Links               | https://docs.medusajs.com/learn/fundamentals/module-links    |
| Service Factory            | https://docs.medusajs.com/learn/fundamentals/modules/service-factory |
| Events & Subscribers       | https://docs.medusajs.com/learn/fundamentals/events-and-subscribers  |
| Admin Extensions           | https://docs.medusajs.com/learn/fundamentals/admin           |
| Cerbos Docs                | https://docs.cerbos.dev/cerbos/latest/index.html             |
| Cerbos Policy Authoring    | https://docs.cerbos.dev/cerbos/latest/policies/authoring_tips.html |
| Cerbos Best Practices      | https://docs.cerbos.dev/cerbos/latest/policies/best_practices.html |

---

## Project Structure

```
cortex-base/
├── src/
│   ├── modules/                    # Custom MedusaJS modules
│   │   ├── pom/                    # Purchase Order Management (reference implementation)
│   │   │   ├── models/             # Data models using DML
│   │   │   ├── service.ts          # Business logic (MedusaService)
│   │   │   ├── index.ts            # Module registration
│   │   │   ├── migrations/         # Auto-generated SQL
│   │   │   └── policy/
│   │   │       └── index.ts        # ⚠ MANDATORY: Cerbos authorization declaration
│   │   ├── uam/                    # User Access Management (roles, permissions, field auth)
│   │   ├── dms/                    # Document Management
│   │   └── <new-module>/           # ← follow Module Creation Guide
│   │       ├── models/
│   │       ├── service.ts
│   │       ├── index.ts
│   │       ├── migrations/
│   │       └── policy/
│   │           └── index.ts        # ⚠ MANDATORY
│   ├── workflows/                  # Cross-module workflows
│   ├── api/                        # REST API routes
│   │   ├── admin/                  # Admin API endpoints
│   │   └── middlewares.ts          # Authorization + field-filter middleware
│   ├── subscribers/                # Event subscribers
│   ├── links/                      # Module link definitions
│   ├── lib/
│   │   └── cerbos/
│   │       ├── builders.ts         # Policy builder helpers (rule, fieldDef, etc.)
│   │       ├── types.ts            # Generated types (IModulePolicy, etc.)
│   │       └── policy-schema.graphql
│   ├── scripts/
│   │   └── seed-cerbos-policies.ts # Policy seeder — registers all module policies
│   ├── admin/                      # Admin UI extensions
│   │   ├── routes/                 # Page components
│   │   ├── config/
│   │   │   └── module-actions.ts   # Permission matrix module definitions
│   │   ├── sidebar-config.ts       # Sidebar visibility configuration
│   │   └── i18n/                   # Translations
│   └── types/
│       └── permissions.ts          # Permission types (ActionConditions, etc.)
├── cerbos/
│   ├── config/
│   │   └── cerbos.yaml             # Cerbos server configuration
│   ├── policies/                   # Legacy YAML (NOT USED — policies are now in TypeScript)
│   ├── audit/                      # Runtime audit logs (git-ignored)
│   └── start-cerbos.ps1            # Windows start script
├── docs/                           # All documentation (see docs/INDEX.md)
├── medusa-config.ts                # Module registration, DB config
└── CLAUDE.md                       # This file
```

---

## Creating a New Module (Step-by-Step)

> **Full guide with code examples:** [docs/modules/MODULE-CREATION-GUIDE.md](docs/modules/MODULE-CREATION-GUIDE.md)

Every module has **three coupled layers** that must be created together:

1. **Medusa module** — models, service, migrations
2. **Cerbos policy** — resource policy, field definitions, field policy (TypeScript in `policy/index.ts`)
3. **Permission matrix UI** — module-actions config, middleware registration, audit trail filter

### Quick Reference Checklist

```
Module code
  ☐ src/modules/<name>/models/<entity>.ts         — model defined (use Medusa DML)
  ☐ src/modules/<name>/models/index.ts            — model exported
  ☐ src/modules/<name>/service.ts                 — MedusaService created
  ☐ src/modules/<name>/index.ts                   — Module() registered
  ☐ medusa-config.ts                              — module added to modules[]

Database
  ☐ npx medusa db:generate <name>                 — migration generated
  ☐ Migration reviewed (SQL correct, no regressions)
  ☐ npx medusa db:migrate                         — migration run

Authorization (MANDATORY — no module ships without this)
  ☐ src/modules/<name>/policy/index.ts            — policy declared using builders
  ☐ policy.resourceKind matches middleware resource string
  ☐ policy.fieldPolicy.resourceKind == "field:" + policy.resourceKind
  ☐ fieldDefinitions covers every exposed API field (NO empty array)
  ☐ Sensitivity levels reviewed against data classification policy
  ☐ Seeder updated: import + entry in src/scripts/seed-cerbos-policies.ts
  ☐ pnpm cerbos:seed                               — policies pushed to Cerbos
  ☐ pnpm check:policies                            — CI guard passes

Permission Matrix UI
  ☐ Module added to MODULE_DEFINITIONS in src/admin/config/module-actions.ts
  ☐ Route mapping added to ROUTE_RESOURCE_MAP in src/api/middlewares.ts
  ☐ Middleware matcher registered in defineMiddlewares
  ☐ Resource added to audit trail filter in src/admin/routes/audit/page.tsx

Routes
  ☐ authorizationMiddleware applied to all routes
  ☐ fieldFilterMiddleware applied to all GET routes
  ☐ fieldValidateMiddleware applied to all PUT/PATCH routes

Audit Trail (audit middleware covers ALL admin mutations globally, but before/after
diffs require an EntityResolver in ROUTE_ENTITY_MAP)
  ☐ EntityResolver added to ROUTE_ENTITY_MAP in src/lib/audit-middleware.ts
  ☐ fetchBefore method retrieves the correct entity by ID
  ☐ entityType matches the response wrapper key (e.g., "purchase_order")
```

### Critical: Cerbos Policies are TypeScript, Not YAML

This project uses **database-backed Cerbos policies** declared in TypeScript. Do **not** create YAML files in `cerbos/policies/` — they will be ignored.

**Flow:**
```
policy/index.ts  →  pnpm cerbos:seed  →  Cerbos PostgreSQL DB + UAM DB + Redis cache
```

Use the builder helpers from `src/lib/cerbos/builders.ts`:
- `resourcePolicy()`, `rule()`, `fieldPolicy()`, `fieldDef()`, `expr()`, `allOf()`, `anyOf()`

See the [Module Creation Guide Step 9](docs/modules/MODULE-CREATION-GUIDE.md#step-9--create-the-policy-declaration) for complete examples.

---

## Development Rules

### Highest Priority

1. **Never run `db:migrate` without reviewing the generated migration SQL first.** Always run `pnpm exec medusa db:generate <name>`, open the migration file, verify it, then run `pnpm exec medusa db:migrate`.
2. **Every module MUST have a `policy/index.ts`.** If it is missing or has empty `fieldDefinitions`, field-level permissions are silently bypassed — data leaks without any error. The CI check (`pnpm check:policies`) enforces this.
3. **Never create Cerbos YAML files.** All policies are TypeScript. Use `pnpm cerbos:seed` to push them.
4. **Never commit directly.** Claude must only stage files (`git add`) and provide the commit message for the developer to review. The developer makes the final commit. Never run `git commit` autonomously.
5. **Commit message format follows [docs/README.md](docs/README.md).** Every commit message Claude proposes MUST start with one of these prefixes — no exceptions, no synonyms (no `feature:`, `bugfix:`, `chore:`):
   - `BREAKING CHANGE:` — backwards-incompatible change (MAJOR version bump)
   - `feat:` — new feature (MINOR version bump)
   - `cr:` — change request on an existing feature (MINOR version bump)
   - `fix:` — bug fix (PATCH version bump)
   - `hotfix:` — production hotfix (PATCH version bump)
   - `misc:` — refactors, docs, tests, tooling (PATCH version bump)

   Pick the prefix by the *user-visible effect* of the change, not the size of the diff. If a change spans multiple categories, split it into separate staged commits.

### MedusaJS Rules

1. **Always use DML** for data models — never raw SQL or ORM directly
2. **Always use Workflows** for operations that modify multiple resources
3. **Always include compensation functions** in workflow steps for rollback
4. **Use Query Graph** for reading data across modules with links
5. **Register modules** in `medusa-config.ts` after creation
6. Medusa auto-adds `created_at`, `updated_at`, `deleted_at` — do not declare them

### Authorization Rules

1. **Apply `authorizationMiddleware`** to every API route that exposes module data
2. **Apply `fieldFilterMiddleware`** to all GET routes returning module data
3. **Apply `fieldValidateMiddleware`** to all PUT/PATCH routes
4. The `resource` string in middleware must match `policy.resourceKind` exactly
5. The `module` string in field middleware must match `fieldDefModule` in the seeder
6. After changing any policy file, always run `pnpm cerbos:seed`

### Cerbos Integration Patterns (where Cerbos shows up across the app)

Cerbos is **the single source of authority for "can principal P do action A on resource R?"** — every gate that depends on identity should ask Cerbos rather than rolling its own role check. Below are the integration points; treat this as the authoritative inventory.

#### 1. API authorization (existing — entry/exit gate)

Every `/admin/*` route is wrapped by:
- `authorizationMiddleware({ resource, action })` — coarse-grained: can this principal even hit this route?
- `fieldFilterMiddleware({ module, resource })` on GETs — strips fields the principal can't read from the response
- `fieldValidateMiddleware({ module, resource })` on writes — rejects writes that touch fields the principal can't modify

**Gotcha:** the `resource` string in middleware MUST match `policy.resourceKind` and the `module` string MUST match `fieldDefModule` in `src/scripts/seed-cerbos-policies.ts`. A typo silently downgrades to "no policy → effective ALLOW for everything," so the field guards become no-ops without errors. Always pair a new module's `policy/index.ts` with a seeder entry in the same PR and run `pnpm check:policies` in CI.

#### 2. UI-side conditional rendering

The frontend reads `/admin/me/permissions` once at boot and caches the result; components hide / disable controls the user lacks the action for. **This is a UX optimization, not a security boundary** — the API middleware (#1) is the actual enforcement. Never trust UI gating for security; never skip API middleware because "the UI hides the button."

#### 3. Notification recipient filtering (Phase 2 of notifications)

When fanning out a notification to N candidate recipients, the `notify()` helper in `src/lib/novu.ts` filters the candidate list through Cerbos **before triggering Novu**:

```ts
// Pseudocode for the recipient pipeline
const candidates = await getCandidateUserIds(...)        // e.g. all admins on a topic
const allowed    = await cerbosFilter(candidates, perm)  // bulk checkResources call
const afterOrg   = applyOrgConfig(allowed, eventName)    // notification-config module
const afterLocks = applyOrgLocks(afterOrg, eventName)    // forced-on/off channels
await novu.trigger({ to: afterLocks, ... })              // Novu applies user prefs internally
```

The mapping `event → (resourceKind, action)` lives in **`src/lib/notification-permission-map.ts`**. Adding a new event without an entry there → recipient filter rejects everyone → safe by default. Mentions (`user.mentioned`) intentionally bypass Cerbos because the actor has explicitly tagged the recipient; the deep-link click still goes through normal API middleware.

**Gotcha:** for fan-outs to large audiences, do ONE bulk `cerbosClient.checkResources({ principals, resources })` call, not N. Field-perm cache TTL (`FIELD_PERM_CACHE_TTL`) does not cover resource-level checks; if this becomes a hot path, add caching at the call site.

#### 4. Workflow gates (mid-flow guards)

For multi-step workflows (e.g. PO approval, document signing), check Cerbos inside workflow steps with `cerbosClient.checkResource()` before the mutation. The middleware (#1) caught the entry, but a long-running workflow may need to re-verify if state or roles changed mid-flight. Pattern:

```ts
const step = createStep("approve-po", async (input, { container }) => {
  const cerbos = container.resolve("cerbosClient")
  const { actions } = await cerbos.checkResource({
    principal: { id: input.userId, roles: input.roles },
    resource: { kind: "purchase_order", id: input.poId, attr: { amount: input.amount } },
    actions: ["approve"],
  })
  if (!actions.approve) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, ...)
  // ... do the approval
})
```

#### 5. Audit trail (existing — automatic)

`auditMiddleware` writes a row for every `/admin/*` mutation, including the principal's id, action, before/after diff (when `ROUTE_ENTITY_MAP` has an `EntityResolver` for the route), request body, response status. Cerbos checks themselves are not audit-logged (would be too noisy); the audit row records the *outcome* (HTTP status). For DENY traces during dev, enable Cerbos's audit log in `cerbos/config/cerbos.yaml`.

#### 6. New modules — the policy is non-negotiable

Every module under `src/modules/<name>/` MUST have `policy/index.ts` with non-empty `fieldDefinitions`. Missing or empty → field-level checks silently bypass. The `pnpm check:policies` CI guard fails the build when this happens. See [docs/modules/MODULE-CREATION-GUIDE.md](docs/modules/MODULE-CREATION-GUIDE.md) Step 9.

### Logging, Error Handling & Audit Rules

1. **All API errors must use the standard format** — use `sendError()` from `src/lib/api-errors.ts` with an `ApiErrorCode`. Never return raw error strings or unstructured objects.
2. **Unhandled exceptions must return 500 INTERNAL_ERROR** — the global `customErrorHandler` in `src/lib/api-error-handler.ts` handles this. Never swallow errors silently in route handlers; let them propagate to the error handler.
3. **Logging format**: JSON in production, pretty-printed in development. Use the Winston logger from `src/lib/logger.ts` — never use bare `console.log` in production code (use `logger.info/warn/error`). `console.error` is acceptable only in middleware catch blocks.
4. **Environment variable validation**: All required env vars are validated at startup via Zod in `src/lib/env.ts`. When adding a new required env var, add it to the Zod schema — the app must exit on missing vars, never silently use defaults for critical config.
5. **Request ID**: Every request gets a UUID via `requestIdMiddleware` (`src/lib/request-id-middleware.ts`). Include `requestId` in error responses. The middleware is applied globally — do not remove it.
6. **Sensitive data**: Passwords, tokens, and secrets must NEVER appear in logs or audit entries. The `sanitizeBody()` function in `src/lib/audit-sanitizer.ts` handles this for audit logs. If adding new sensitive field names, add them to `SENSITIVE_KEYS` in that file.
7. **Audit logging is global** — `auditMiddleware` is applied to ALL `/admin/*` mutations (POST/PUT/PATCH/DELETE) via a single global matcher in `middlewares.ts`. GET requests are never audit-logged. New admin routes are automatically covered.
8. **Before/after diffs require an EntityResolver** — to get change diffs for a new entity, add an entry to `ROUTE_ENTITY_MAP` in `src/lib/audit-middleware.ts`. Routes without a resolver still get a full audit entry (user, action, body, status, duration) but no diff.
9. **Audit log immutability** — the `audit_log` table has `REVOKE UPDATE, DELETE` enforced at the database level. Never create migrations that grant UPDATE/DELETE on `audit_log`.

### Code Organization

1. **One module per domain** — keep modules focused
2. **Shared types** go in `src/types/`
3. **Cross-module operations** should use workflows
4. **Authorization checks** happen at API route level (middleware)
5. **Business logic** belongs in module services
6. **Validation** should use Zod schemas at API routes

### Admin UI Routes

1. Only **parent routes** should have `defineRouteConfig` with `label` — child routes with `defineRouteConfig` appear as separate sidebar items
2. Use the sidebar-config to hide default Medusa modules not relevant to Cortex

### Naming Conventions

#### Variables — camelCase

Names must be descriptive and meaningful. Avoid abbreviations unless widely understood.

```ts
// Good
const orders = []
const orderDetail = {}
const isOrderProcessed = false
const totalInvoiceAmount = 0

// Boolean variables must start with: is, has, can, should, will, etc.
const isActive = true
const hasPermission = false
const canApprove = true
```

#### Functions — camelCase, verb-first

Must start with a verb and clearly describe what the function does.

```ts
getOrders()
createOrder()
getOrderById()
calculateDiscount()
validateUserInput()
```

#### Classes & Models — PascalCase

No underscores or hyphens.

```ts
class OrderService {}
class OrderController {}
class ProductModel {}
class InventoryManager {}
```

#### Model Attributes — snake_case

All database model fields use snake_case (Medusa DML convention).

```ts
product_master
order_id
created_at
updated_at
```

#### Constants — UPPER_CASE

Words separated by underscores.

```ts
const DISCOUNT_PERCENT = 10
const MAX_RETRY_COUNT = 3
const API_TIMEOUT = 5000
const DEFAULT_PAGE_SIZE = 20
```

#### General Naming Best Practices

1. **Maintain consistency** — do not mix naming styles within the same file or module
2. **Single responsibility in naming** — one name should describe one purpose
3. **No abbreviations** unless universally understood (e.g., `id`, `url`, `api`)
4. **TypeScript interfaces/types** use PascalCase (e.g., `OrderPayload`, `InvoiceResponse`)
5. **File names** use kebab-case matching the module code (e.g., `order-service.ts`, `invoice-model.ts`)

---

## Running the System

> Full Docker documentation: [docs/DOCKER.md](docs/DOCKER.md)

### Prerequisites

- Node.js 20+ (with corepack enabled: `corepack enable`)
- Docker Desktop 4+ (must be running)
- `.env` file (copy from `.env.template`)

### Docker Compose (Recommended)

```bash
# Development (hot reload)
docker compose --profile dev up

# Production
docker compose --profile prod up
```

Dev and prod share port 9000 — only run one at a time.

### Local Development (Without Docker for Medusa)

You need **two terminals** running simultaneously:

**Terminal 1 — Cerbos (authorization engine):**
```bash
pnpm cerbos:start:win     # Windows PowerShell
pnpm cerbos:start         # Linux/macOS
```
Wait for `"Found N executable policies"` in the log output. Leave running.

**Terminal 2 — Medusa (API + admin dashboard):**
```bash
pnpm dev
```

### Common Commands

```bash
# Database
pnpm exec medusa db:generate <module-name>    # Generate migration from models
pnpm exec medusa db:migrate                    # Run pending migrations

# Cerbos
pnpm cerbos:start:win                 # Start Cerbos (Windows)
pnpm cerbos:stop                      # Stop Cerbos
pnpm cerbos:seed                      # Push policies from TypeScript to Cerbos DB
pnpm cerbos:test                      # Validate all Cerbos policies
pnpm check:policies                   # CI guard — verify all modules have policies

# Development
pnpm dev                              # Start Medusa dev server
pnpm codegen                          # Regenerate types from GraphQL schema
pnpm exec tsc --noEmit                # Type-check without emitting
```

---

## Dashboard Fork Workflow

The admin dashboard comes from a forked `medusa` repo, published to a private Verdaccio registry:

```bash
# In the forked medusa repo:
cd medusa/packages/admin/dashboard
yarn build                               # Build (~35s, uses tsup)
npm publish                              # Publish to private Verdaccio registry

# In cortex-base:
pnpm install                             # Pull updated package
rm -rf node_modules/.vite               # ⚠ CRITICAL: Clear Vite cache
# Then restart dev server
```

**Important:** You must rebuild `dist/` in the forked repo — editing source alone won't propagate.

---

## Cortex Modules Overview

Status is tracked in [docs/README.md](docs/README.md) — that file is authoritative. If you add or finish a module, update both files in the same change.

| Code     | Module                           | Category     | Priority  | Status      |
| -------- | -------------------------------- | ------------ | --------- | ----------- |
| POM      | Purchase Order Management        | Procurement  | Critical  | Implemented |
| UAM      | User Access Management           | System       | Important | Implemented |
| DMS      | Document Management              | Document     | Important | Implemented |
| IR       | Invoice Reconciliation           | Finance      | Critical  | Planned     |
| DPM      | DPM Compliance Engine            | Compliance   | Critical  | Planned     |
| SPL      | Spare Parts Logistics            | Logistics    | Important | Planned     |
| BMS      | Bidding Management System        | Procurement  | Critical  | Planned     |
| SRM      | Supplier Relationship Management | Vendor       | Critical  | Planned     |
| CRM      | Customer Relationship Management | Customer     | Important | Planned     |
| QA/QC    | Quality Assurance & Control      | Quality      | Critical  | Planned     |
| SCM      | Supply Chain & Logistics         | Supply Chain | Critical  | Planned     |
| DV       | Document Vault                   | Document     | Important | Planned     |
| D&R      | Dashboard & Reporting            | Analytics    | Critical  | Planned     |
| ACC      | Accounting Module                | Finance      | Critical  | Planned     |
| PBG/OD   | PBG/OD Facility Tracking         | Finance      | Critical  | Planned     |
| EI       | Email Integration                | Integration  | Important | Planned     |
| PIM      | Parts Information Management     | Master Data  | Critical  | Planned     |
| PRISM-AI | PRISM AI Engine                  | AI/ML        | Strategic | Planned     |
| TAI      | Travel Automation                | Integration  | Important | Planned     |
| SP       | Security Platform                | Security     | Important | Planned     |
| VM       | Vendor Management                | Vendor       | Critical  | Planned     |

### Module Dependencies

```
POM (Purchase Order) ──────► SRM (Supplier)
    │                           │
    ├──► PIM (Parts Info)       │
    │                           │
    ├──► IR (Invoice) ◄─────────┘
    │       │
    │       └──► ACC (Accounting)
    │
    ├──► DPM (Compliance)
    │
    ├──► QA/QC (Quality)
    │
    └──► SCM (Supply Chain)
            │
            └──► SPL (Spare Parts)

UAM (Access) ──► All Modules (Authorization via Cerbos)
DV (Documents) ──► All Modules (Attachments)
D&R (Reports) ◄── All Modules (Analytics)
```

---

## After Module Implementation (MANDATORY)

Create module documentation in `docs/modules/<module-code>/` following the POM module as a template:

```
docs/modules/<module-code>/
├── README.md           # Module overview, features, quick start
├── data-models.md      # All data models with field descriptions
├── api-reference.md    # All API endpoints with request/response examples
├── workflows.md        # Workflow documentation with Mermaid diagrams
├── authorization.md    # Cerbos policies and role permissions
├── events.md           # Events emitted and consumed
├── integration.md      # Integration points with other modules
└── examples.md         # Usage examples and common scenarios
```

Update [docs/INDEX.md](docs/INDEX.md) and [docs/README.md](docs/README.md) with links to the new module docs.

---

## Core KPIs

1. **Bid Submission Time** — Rapid and predictable response
2. **I-Note Correction Cycles** — Minimal, first-time-right approvals
3. **BOE/LD Penalty** — Low penalty, rare leakages
4. **Navy Document Rejection** — Near-flawless accuracy
5. **MSME Compliance (Payment)** — Consistent, timely payments
6. **Order Cycle Time** — Shortened tender-to-payment cycle
7. **Compliance & Audit Trail** — Complete, audit-ready histories
8. **Tender Success Rate** — Higher conversion, better-qualified bids

---

## UMPESL WMS clickable mock (`wms-mock/`)

`wms-mock/` is a separate, front-end-only clickable mock of the UMPESL Smart Water Management System (Vite + React + MSW, no backend). It is the reference for the real build on Cortex and is updated through numbered BA prompts (latest: v1.7 Reports and Analytics prompt, 18-12-2026; before it v1.8 feedback prompts and v1.6).

**Before working in `wms-mock/`, read [wms-mock/CLAUDE.md](wms-mock/CLAUDE.md).** It holds the run and check commands, demo sign-in, code layout, the mock's rules (SEC-01 read-only, Viewer never sees NRW, IST, scope, masking, maker-checker, phase badges), the v1.5 design-token rules, Figma source handling, tests, version history, open items and the per-prompt way of working. Keep it up to date at the end of every BA prompt.

The git rules above apply to the mock too: stage only, never commit, propose messages with the prefixes listed. The Cerbos/MedusaJS module rules do not apply to the mock.
