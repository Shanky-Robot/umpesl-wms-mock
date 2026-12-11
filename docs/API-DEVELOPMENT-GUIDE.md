# Backend Development Guide

> The mental framework for designing and building any module in cortex-base —
> models, services, workflows, API routes, and tests.
> All examples use the Mimir `developers` resource and POM `purchase_order` as reference.

**Last Updated**: 2026-06-26

---

## Quick Navigation

| I need to think about... | Jump to |
|---|---|
| How all pieces fit together | [§1 — The mental model](#1-the-mental-model) |
| Designing data models | [§2 — Models](#2-models) |
| Writing service methods | [§3 — Services](#3-services) |
| Writing workflows | [§4 — Workflows](#4-workflows) |
| Planning API routes | [§5 — Planning routes](#5-planning-api-routes) |
| Writing route handlers | [§6 — Handler anatomy](#6-handler-anatomy) |
| Handling errors | [§7 — Error taxonomy](#7-error-taxonomy) |
| Middleware wiring | [§8 — Middleware wiring](#8-middleware-wiring) |
| Manual testing | [§9 — Manual testing](#9-manual-testing) |
| Automated testing | [§10 — Automated testing](#10-automated-testing) |
| Full checklist | [§11 — Checklist](#11-complete-checklist) |

---

## 1. The Mental Model

Every module in cortex-base has four layers. They are built bottom-up and used top-down:

```
┌─────────────────────────────────────────────────┐
│               API Routes (src/api/)              │  ← entry point, thin
│  Validates input → calls workflow or service     │
├─────────────────────────────────────────────────┤
│           Workflows (src/workflows/)             │  ← orchestration
│  Multi-step operations with rollback support     │
├─────────────────────────────────────────────────┤
│         Service (src/modules/<name>/service.ts)  │  ← domain logic
│  Business rules, calculations, state machines   │
├─────────────────────────────────────────────────┤
│         Models (src/modules/<name>/models/)      │  ← data shape
│  What exists, what it looks like, constraints   │
└─────────────────────────────────────────────────┘
```

**The cardinal rule of each layer:**

| Layer | Single responsibility |
|---|---|
| Model | Define what data looks like and its constraints |
| Service | Business logic for ONE module's domain |
| Workflow | Orchestrate across services; handle rollback |
| Route | Validate input, call workflow/service, return response |

**Violations that cause bugs:**
- Business logic in a route handler → cannot be reused or tested in isolation
- Cross-module calls inside a service → creates tight coupling, no rollback on failure
- DB queries in a workflow step beyond calling the service → steps should delegate to services
- Validation in the service → validation belongs at the API boundary (Zod) or the workflow entry step

Build bottom-up (model → service → workflow → route). Think top-down (what does the API consumer need? → what workflow achieves that? → what service methods does the workflow call? → what model supports those methods?).

---

## 2. Models

### 2.1 Start with domain questions, not field lists

Before opening a file, answer:

1. **What is the core entity?** (one noun — `Developer`, `FrdDraft`, `SkillScore`)
2. **What makes it unique?** (the natural key — `email`, `clickup_user_id`)
3. **What is its lifecycle?** (does it have a status? what are the states?)
4. **What does it relate to?** (same module = FK column; different module = module link)
5. **What needs to be searchable or filterable?** (those get `.searchable()` or indexes)

### 2.2 DML field type reference

```typescript
import { model } from "@medusajs/framework/utils"

const MyEntity = model.define("my_entity", {
  // Identity
  id: model.id().primaryKey(),               // UUID, auto-generated, always first

  // Text fields
  name: model.text(),                        // NOT NULL
  description: model.text().nullable(),      // allows NULL
  email: model.text().unique(),              // unique constraint
  clickup_id: model.text().searchable(),     // adds GIN index for text search

  // Numbers
  count: model.number(),                     // integer (JS number)
  score_raw: model.number().default(0),      // with DB default
  price: model.bigNumber(),                  // for money/large decimals — use for financial fields

  // Enums — always define as a const object, not inline
  status: model.enum(Object.values(MyStatus)).default(MyStatus.DRAFT),

  // Dates
  due_date: model.dateTime(),
  completed_at: model.dateTime().nullable(), // nullable = optional in practice

  // Flexible/nested data
  metadata: model.json().nullable(),         // arbitrary JSON blob
  sections: model.json(),                    // typed JSON array (define the shape in TS, not DML)

  // Boolean
  is_active: model.boolean().default(true),
})
```

**When to use `bigNumber` vs `number`:**
- `bigNumber` → money, prices, totals, anything that needs decimal precision at scale
- `number` → counts, quantities, raw integer scores, version numbers

**When to use `json`:**
- Structured data that varies per record and doesn't need to be queried by individual field
- Arrays of objects (`sections`, `tags`, `line items` nested in parent)
- Configuration objects (`metadata`, `settings`)
- Never use `json` for data you need to filter or sort on — those should be proper columns

### 2.3 Enum design pattern

Always define enums as `const` objects, not TypeScript enums or inline strings:

```typescript
// ✅ Correct — exportable, usable in Zod, readable in DB
export const DeveloperBand = {
  INTERN: "intern",
  SDE1: "sde1",
  SDE2: "sde2",
  SENIOR_SDE: "senior_sde",
  TECH_LEAD: "tech_lead",
} as const

// In the model:
current_band: model.enum(Object.values(DeveloperBand))

// In Zod schema (route file):
const BandValues = Object.values(DeveloperBand) as [string, ...string[]]
z.enum(BandValues)

// ❌ Wrong — TypeScript enum, doesn't interop cleanly with Zod or Medusa DML
enum Band { INTERN = "intern", SDE1 = "sde1" }
```

### 2.4 Lifecycle / status pattern

If an entity has meaningful states, define them up front because they drive your workflow and service logic:

```typescript
export const PurchaseOrderStatus = {
  DRAFT: "draft",
  SUBMITTED: "submitted",
  APPROVED: "approved",
  IN_PROGRESS: "in_progress",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
} as const
```

Draw the state machine before coding:

```
DRAFT ──submit──► SUBMITTED ──approve──► APPROVED ──► IN_PROGRESS ──► DELIVERED
  ▲                  │                      │
  └──reject──────────┘          cancel ─────┴──► CANCELLED
```

Every arrow on the diagram is a workflow. Every state is a value in the enum. Every invalid transition is an `INVALID_STATE` error in the validation step.

### 2.5 Relationships

**Same module → FK column (text field)**
```typescript
// line item belongs to purchase order — both in POM module
purchase_order_id: model.text().searchable(),  // searchable = indexed FK
```

**Different modules → module link** (defined in `src/links/`)

Never add a `medusa_user_id` column to a module model. If you need to link to a Medusa entity or another module's entity, create a link file. See [Module Creation Guide](./modules/MODULE-CREATION-GUIDE.md) for the link pattern.

### 2.6 What Medusa adds automatically

Never declare these — Medusa adds them to every model:
- `created_at` (dateTime)
- `updated_at` (dateTime)
- `deleted_at` (dateTime, soft delete)

### 2.7 Model design checklist

```
☐ Core entity named clearly (noun, singular)
☐ Natural unique key identified and marked .unique()
☐ Status enum defined as const object (if entity has lifecycle)
☐ Required vs nullable fields classified
☐ Money/decimal fields use bigNumber()
☐ Searchable/filterable fields marked .searchable() or have indexes
☐ JSON fields only for data not needed in WHERE clauses
☐ Cross-module relationships are links, not FK columns
☐ Medusa auto-fields (created_at, updated_at, deleted_at) NOT declared
```

---

## 3. Services

### 3.1 What a service IS

A service is the domain expert for exactly one module. It contains all business logic that:
- Reads or writes only its own module's tables
- Enforces business rules (state transitions, calculations, validations)
- Has no knowledge of HTTP, authorization, or other modules

### 3.2 What MedusaService gives you for free

Extending `MedusaService` auto-generates CRUD for every model you register:

```typescript
class MimirService extends MedusaService({
  MimirDeveloper,
  MimirSkillScore,
}) {}
```

Generated methods — pattern is `{verb}{ModelName}{s}`:

```typescript
// Create (always plural, even for one)
await mimirService.createMimirDevelopers({ email: "...", ... })

// List
await mimirService.listMimirDevelopers({ status: "active" }, { skip: 0, take: 20 })

// List + count (for pagination)
await mimirService.listAndCountMimirDevelopers({ status: "active" }, { skip: 0, take: 20 })

// Retrieve single (throws if not found)
await mimirService.retrieveMimirDeveloper(id)

// Update (takes { id, ...fields } or array of those)
await mimirService.updateMimirDevelopers({ id, status: "on_leave" })

// Delete (takes array of ids — soft deletes via deleted_at)
await mimirService.deleteMimirDevelopers([id])
```

You only write custom methods for logic that goes beyond these primitives.

### 3.3 What to put in custom service methods

**Yes — belongs in a service method:**
- Derived calculations: `recalculateTotals(poId)` — reads line items, sums them, updates PO
- State machine logic: `submitForApproval(poId, submitterId)` — validates state, updates status
- Sequence generation: `generatePONumber()` — reads last PO, increments counter
- Domain aggregation: `getPOWithDetails(poId)` — retrieves PO with related line items, approvals, deliveries in one call
- Field validation at domain level: `validateGSTNumber(gst)`, `validatePANNumber(pan)`

**No — does NOT belong in a service method:**
- HTTP request/response handling
- Calling another module's service directly (use a workflow)
- Authorization checks (Cerbos handles this at the middleware layer)
- Sending emails or notifications (emit an event instead)
- Zod schema validation (belongs in the route)

### 3.4 Service method pattern

```typescript
// src/modules/mimir/service.ts

class MimirService extends MedusaService({
  MimirDeveloper,
  MimirSkillScore,
}) {
  // ── Utilities ──────────────────────────────────────────────────
  // Scaled numeric field helpers (score stored as 0-500, displayed as 0.0-5.0)
  getScore(scoreRaw: number): number {
    return scoreRaw / 100
  }

  toScoreRaw(score: number): number {
    return Math.round(score * 100)
  }

  // ── Domain logic ────────────────────────────────────────────────
  async getActiveCount(): Promise<number> {
    const [, count] = await this.listAndCountMimirDevelopers({ status: "active" })
    return count
  }

  async deactivateDeveloper(id: string, reason: string): Promise<void> {
    // 1. Validate current state
    const developer = await this.retrieveMimirDeveloper(id)
    if (developer.status === "deactivated") {
      throw new Error(`Developer ${id} is already deactivated`)
    }

    // 2. Apply the state change
    await this.updateMimirDevelopers({
      id,
      status: "deactivated",
      metadata: { ...(developer.metadata ?? {}), deactivation_reason: reason },
    })
  }
}
```

### 3.5 Service design checklist

```
☐ Service only touches its own module's tables
☐ Custom methods added only for logic beyond basic CRUD
☐ No cross-module calls inside service methods
☐ State validation happens before mutation (not caught from DB errors)
☐ Domain errors thrown as plain Errors (caught by workflow/route)
☐ No HTTP concepts (req, res) anywhere in the service
```

---

## 4. Workflows

### 4.1 Service call vs Workflow — the decision

| Use a **direct service call** | Use a **workflow** |
|---|---|
| Single module, single table | Touches two or more modules |
| Nothing to roll back on failure | Partial failure would corrupt state |
| Simple CRUD | Has meaningful side effects (events, emails) |
| Route creates a simple record | Route creates a developer + seeds skill scores + creates notification prefs |

**The smell test**: if you write `await serviceA.doX()` then `await serviceB.doY()` in the same route handler, stop. Extract it into a workflow. If serviceB fails, serviceA's changes cannot be undone without compensation logic.

### 4.2 Workflow anatomy

Every workflow has three parts: steps, compensation (rollback), and the workflow definition.

```typescript
// src/workflows/mimir/onboard-developer.ts

import {
  createWorkflow,
  createStep,
  StepResponse,
} from "@medusajs/framework/workflows-sdk"
import { MIMIR_MODULE } from "../../modules/mimir"

// ── Step 1: Validate ──────────────────────────────────────────────
// Always validate first. If this step throws, nothing has been written yet.
const validateInputStep = createStep(
  "validate-onboard-input",
  async (input: OnboardDeveloperInput) => {
    if (!input.email) throw new Error("email is required")
    if (!input.clickup_user_id) throw new Error("clickup_user_id is required")
    // No return value needed — validation steps just throw or pass
    return new StepResponse(null)
  }
)

// ── Step 2: Create developer ──────────────────────────────────────
const createDeveloperStep = createStep(
  "create-mimir-developer",
  async (input: OnboardDeveloperInput, { container }) => {
    const mimirService = container.resolve(MIMIR_MODULE) as any
    const developer = await mimirService.createMimirDevelopers({
      clickup_user_id: input.clickup_user_id,
      email: input.email,
      full_name: input.full_name,
      current_band: input.current_band,
      target_band: input.target_band,
      joined_date: new Date(input.joined_date),
      bootstrap_mode: input.bootstrap_mode,
    })
    // Return the created record so the compensation can delete it
    return new StepResponse(developer, developer.id)
  },
  // Compensation: runs if a LATER step fails
  async (developerId: string, { container }) => {
    if (!developerId) return
    const mimirService = container.resolve(MIMIR_MODULE) as any
    await mimirService.deleteMimirDevelopers([developerId])
  }
)

// ── Step 3: Seed skill scores ─────────────────────────────────────
const seedSkillScoresStep = createStep(
  "seed-mimir-skill-scores",
  async (
    { developerId, initialScores }: { developerId: string; initialScores: SkillScoreInput[] },
    { container }
  ) => {
    const mimirService = container.resolve(MIMIR_MODULE) as any
    const scores = await mimirService.createMimirSkillScores(
      initialScores.map(s => ({ ...s, developer_id: developerId }))
    )
    return new StepResponse(scores, scores.map((s: any) => s.id))
  },
  // Compensation: delete the scores if a later step fails
  async (scoreIds: string[], { container }) => {
    if (!scoreIds?.length) return
    const mimirService = container.resolve(MIMIR_MODULE) as any
    await mimirService.deleteMimirSkillScores(scoreIds)
  }
)

// ── Workflow definition ───────────────────────────────────────────
export const onboardDeveloperWorkflow = createWorkflow(
  "onboard-developer",
  function (input: OnboardDeveloperInput) {
    validateInputStep(input)

    const developer = createDeveloperStep(input)

    const scores = seedSkillScoresStep({
      developerId: developer.id,
      initialScores: input.initial_scores ?? [],
    })

    return { developer, scores }
  }
)
```

**Calling the workflow from a route:**
```typescript
const { result } = await onboardDeveloperWorkflow(req.scope).run({
  input: {
    ...body,
    metadata: {
      user_id: (req as any).auth_context?.actor_id ?? "unknown",
      ip: req.ip ?? "unknown",
      user_agent: req.headers["user-agent"] ?? "unknown",
    },
  },
})
res.status(201).json({ developer: result.developer })
```

### 4.3 The compensation pattern (rollback)

Compensation is the second argument to `createStep`. It runs automatically if any later step in the workflow throws.

```
Step 1: validate     → no compensation needed (nothing written)
Step 2: create PO    → compensation: delete the PO
Step 3: create items → compensation: delete the items
Step 4: calc totals  → compensation: revert PO total_amount
Step 5: emit event   → (no compensation — event already fired)

If Step 4 fails:
  → Step 3 compensation runs (deletes items)
  → Step 2 compensation runs (deletes PO)
  → Step 1 compensation skipped (nothing to undo)
```

**Rules for compensation:**
- Only write compensation for steps that mutate state
- The second argument to `createStep` receives whatever you passed as the second argument to `new StepResponse()` — use this to pass the ID(s) of what was created
- Compensations run in reverse order (last step first)
- Never throw from a compensation — log and continue, or you'll break the rollback chain
- Events emitted via `emitEventStep` should be last — they cannot be recalled, so don't add compensation for them

### 4.4 Validation step pattern

Always put validation as the FIRST step. Nothing gets written before it passes.

```typescript
const validatePOForSubmissionStep = createStep(
  "validate-po-for-submission",
  async ({ poId, submitterId }: SubmitInput, { container }) => {
    const pomService = container.resolve(POM_MODULE) as any

    // 1. Existence check
    const po = await pomService.retrievePurchaseOrder(poId)

    // 2. State check
    if (po.status !== "draft") {
      throw new Error(`PO ${poId} cannot be submitted — status is "${po.status}", expected "draft"`)
    }

    // 3. Business rule checks
    if (po.created_by !== submitterId) {
      throw new Error("Only the creator can submit a PO for approval")
    }

    const [, count] = await pomService.listAndCountPurchaseOrderLineItems({ purchase_order_id: poId })
    if (count === 0) {
      throw new Error("Cannot submit PO with no line items")
    }

    return new StepResponse({ po })  // pass validated data to next steps
  }
)
```

### 4.5 Workflow file structure

```
src/workflows/
└── mimir/
    ├── index.ts                      ← exports all mimir workflows
    ├── onboard-developer.ts          ← onboardDeveloperWorkflow
    ├── update-skill-scores.ts        ← updateSkillScoresWorkflow
    └── process-sprint-outcomes.ts    ← processSprintOutcomesWorkflow
```

**Naming conventions:**
- File: `verb-noun.ts` (kebab-case) — `create-purchase-order.ts`
- Workflow const: `verbNounWorkflow` (camelCase) — `createPurchaseOrderWorkflow`
- Step const: `verbNounStep` (camelCase) — `validateInputStep`
- Step ID string: `"verb-noun"` (kebab-case) — `"validate-input"`

### 4.6 When NOT to use a workflow

Don't wrap a simple CRUD in a workflow just for consistency. It adds boilerplate with no benefit:

```typescript
// ❌ Unnecessary workflow — single module, nothing to roll back
export const createDeveloperWorkflow = createWorkflow("create-developer", function(input) {
  return createDeveloperStep(input)
})

// ✅ Just call the service directly from the route
const developer = await mimirService.createMimirDevelopers({ ...body })
```

### 4.7 Workflow design checklist

```
☐ Decision made: workflow justified (multi-module OR side effects OR rollback needed)?
☐ Validation step is first — throws before any DB write
☐ Each mutating step has a compensation function
☐ Compensation receives the ID(s) to clean up via StepResponse second arg
☐ Event emission step is last (cannot be compensated)
☐ No cross-step state via closure — use StepResponse return values
☐ Workflow exported from module's index.ts
☐ Route uses workflow.run({ input: { ...body, metadata: { user_id, ip, ... } } })
```

---

## 5. Planning API Routes

### 5.1 Field classification (from the model)

Read the model and sort every field into three buckets:

| Bucket | What it means | Example |
|---|---|---|
| **Required on create** | Non-nullable, no default | `email`, `full_name`, `clickup_user_id` |
| **Optional** | Nullable or has a default | `github_username` (nullable), `status` (defaults to `active`) |
| **System-managed** | Never from client | `id`, `created_at`, `updated_at` |

The required/optional split is your Zod schema. System-managed fields are never in the schema.

### 5.2 Map the full CRUD surface

Before writing any handler, sketch all routes and the service method or workflow each calls:

| Method | Path | Purpose | Calls |
|---|---|---|---|
| `POST` | `/admin/mimir/developers` | Create developer | `createMimirDevelopers()` or `onboardDeveloperWorkflow` |
| `GET` | `/admin/mimir/developers` | List with filters | `listAndCountMimirDevelopers()` |
| `GET` | `/admin/mimir/developers/:id` | Fetch one | `retrieveMimirDeveloper()` |
| `PUT` | `/admin/mimir/developers/:id` | Update fields | `updateMimirDevelopers()` |
| `DELETE` | `/admin/mimir/developers/:id` | Soft delete | `deleteMimirDevelopers()` |
| `POST` | `/admin/mimir/developers/:id/deactivate` | State action | `deactivateDeveloperWorkflow` |

**Action routes vs PUT**: give an action its own route when it has its own Cerbos authorization rule (e.g., `deactivate` distinct from `update`). If it's just a field change with no special auth, it's a PUT.

### 5.3 Design response shapes first

Decide and write down the shape before coding. The response key name matters — `fieldFilterMiddleware` identifies records by it.

```typescript
// List
{ developers: [...], count: 45, limit: 20, offset: 0 }

// Single (GET :id, POST create, PUT update)
{ developer: { id, email, full_name, ... } }

// Delete
{ id: "xxx", deleted: true }

// Action routes
{ developer: { ...updated }, message: "Developer deactivated" }
```

---

## 6. Handler Anatomy

Every handler follows this exact structure — never mix layers:

```
VALIDATE → EXECUTE → RESPOND
```

### 6.1 POST (create)

```typescript
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    // ── 1. VALIDATE ──────────────────────────────────────────
    const body = CreateDeveloperSchema.parse(req.body)

    // ── 2. EXECUTE ───────────────────────────────────────────
    const mimirService = req.scope.resolve(MIMIR_MODULE) as any
    const developer = await mimirService.createMimirDevelopers({
      ...body,
      joined_date: new Date(body.joined_date),
    })

    // ── 3. RESPOND ───────────────────────────────────────────
    res.status(201).json({ developer })

  } catch (error) {
    if (error instanceof z.ZodError) { sendZodError(res, error); return }
    const msg = (error as Error)?.message ?? ""
    if (msg.includes("unique") || msg.includes("duplicate")) {
      sendError(res, ApiErrorCode.CONFLICT, "A developer with that email or clickup_user_id already exists", 409)
      return
    }
    throw error
  }
}
```

### 6.2 GET (list)

```typescript
const ListQuerySchema = z.object({
  status: z.enum(StatusValues).optional(),
  current_band: z.enum(BandValues).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = ListQuerySchema.parse(req.query)      // note: req.query not req.body
    const mimirService = req.scope.resolve(MIMIR_MODULE) as any

    const filters: Record<string, unknown> = {}
    if (query.status) filters.status = query.status
    if (query.current_band) filters.current_band = query.current_band

    const [developers, count] = await mimirService.listAndCountMimirDevelopers(
      filters,
      { skip: query.offset, take: query.limit, order: { created_at: "DESC" } },
    )

    res.json({ developers, count, limit: query.limit, offset: query.offset })
  } catch (error) {
    if (error instanceof z.ZodError) { sendZodError(res, error); return }
    throw error
  }
}
```

### 6.3 GET single + PUT + DELETE (`[id]/route.ts`)

```typescript
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const mimirService = req.scope.resolve(MIMIR_MODULE) as any
  try {
    const developer = await mimirService.retrieveMimirDeveloper(id)
    res.json({ developer })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Developer ${id} not found`, 404)
  }
}

export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { id } = req.params
    const body = UpdateDeveloperSchema.parse(req.body)
    const mimirService = req.scope.resolve(MIMIR_MODULE) as any

    // Existence check before mutation
    await mimirService.retrieveMimirDeveloper(id)

    const developer = await mimirService.updateMimirDevelopers({ id, ...body })
    res.json({ developer })
  } catch (error) {
    if (error instanceof z.ZodError) { sendZodError(res, error); return }
    if ((error as Error)?.message?.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Developer ${req.params.id} not found`, 404)
      return
    }
    throw error
  }
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const mimirService = req.scope.resolve(MIMIR_MODULE) as any
  await mimirService.deleteMimirDevelopers([id])
  res.json({ id, deleted: true })
}
```

---

## 7. Error Taxonomy

Map every failure mode before writing the handler.

| Scenario | Status | `ApiErrorCode` | Detection |
|---|---|---|---|
| Body fails Zod | 400 | (via `sendZodError`) | `error instanceof z.ZodError` |
| Unique constraint violation | 409 | `CONFLICT` | `msg.includes("unique")` |
| Record not found | 404 | `RESOURCE_NOT_FOUND` | `msg.includes("not found")` |
| Invalid state for this operation | 400 | `INVALID_STATE` | check before service call |
| Unexpected error | 500 | `INTERNAL_ERROR` | `throw error` → `customErrorHandler` |

**Rules:**
- Catch what you predict, throw the rest — never swallow errors silently
- State checks happen before the service call, not inside the catch block
- Never return raw error objects — always `sendError()` or `sendZodError()`

---

## 8. Middleware Wiring

Four edits to `src/api/middlewares.ts` for every new resource.

### 8.1 ROUTE_RESOURCE_MAP

```typescript
const ROUTE_RESOURCE_MAP: Record<string, string> = {
  // existing...
  "/admin/mimir/developers": "mimir_developer",   // ← must match policy.resourceKind exactly
}
```

### 8.2 getResourceIdFromPath

```typescript
// For nested paths like /admin/mimir/developers/:id
const mimirMatch = path.match(/\/admin\/mimir\/[\w-]+\/([^/]+)/)
return mimirMatch ? mimirMatch[1] : null
```

### 8.3 recordKeys in fieldFilterMiddleware

```typescript
const recordKeys = [
  "purchase_order", "vendor", "contract", "document",
  "developer",   // ← matches { developer: {...} } in single-record GET responses
]
```

### 8.4 Matcher blocks

```typescript
// ── Mimir ──
{ matcher: "/admin/mimir*", middlewares: [cortexAuthorizationMiddleware] },
{ matcher: "/admin/mimir*", method: ["GET"], middlewares: [fieldFilterMiddleware("mimir")] },
{ matcher: "/admin/mimir*", method: ["PUT", "PATCH"], middlewares: [fieldValidateMiddleware("mimir")] },
```

---

## 9. Manual Testing

### 9.1 Get an auth token

```bash
TOKEN=$(curl -s -X POST http://localhost:9000/auth/admin/emailpass \
  -H "Content-Type: application/json" \
  -d '{"email": "mark@cidroy.com", "password": "ChangeMe123!"}' \
  | jq -r '.token')
```

### 9.2 Create (POST)

```bash
# Happy path
curl -s -X POST http://localhost:9000/admin/mimir/developers \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "clickup_user_id": "cu_12345",
    "email": "avinash@cidroy.com",
    "full_name": "Avinash Kumar",
    "current_band": "sde2",
    "target_band": "sde3",
    "joined_date": "2024-01-15T00:00:00.000Z",
    "bootstrap_mode": "existing_no_data"
  }' | jq .
# Expected: 201 + { "developer": { "id": "...", ... } }

# Missing required field → 400
curl -s -X POST http://localhost:9000/admin/mimir/developers \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"email": "test@cidroy.com"}' | jq .

# Invalid enum → 400
curl -s -X POST http://localhost:9000/admin/mimir/developers \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{..., "current_band": "junior"}' | jq .

# Duplicate email → 409
# (run the happy path twice)

# No token → 401
curl -s -X POST http://localhost:9000/admin/mimir/developers \
  -H "Content-Type: application/json" \
  -d '{...}' | jq .
```

### 9.3 List (GET)

```bash
curl -s "http://localhost:9000/admin/mimir/developers" \
  -H "Authorization: Bearer $TOKEN" | jq .

curl -s "http://localhost:9000/admin/mimir/developers?status=active&current_band=sde2&limit=10" \
  -H "Authorization: Bearer $TOKEN" | jq .
```

### 9.4 What to verify on every new endpoint

```
☐ Happy path → correct status code + correct response shape
☐ Missing required field → 400
☐ Invalid enum value → 400
☐ Non-existent :id → 404
☐ No auth token → 401
☐ Duplicate unique field → 409 (create endpoints)
☐ Wrong state for the operation → 400 (action endpoints)
```

---

## 10. Automated Testing

### 10.1 What to test where

| Layer | Test type | What to test |
|---|---|---|
| Model | Unit | Enum value coverage, field defaults |
| Service | Unit | Business rule methods (state transitions, calculations) |
| Workflow | Unit | Step logic in isolation (mock service, check compensation called on failure) |
| Route handler | Unit | Schema validation, correct response shape, service not called on bad input |
| End-to-end | Integration | Full create + retrieve cycle against real DB |

### 10.2 Unit test — schema validation

```typescript
// src/modules/mimir/__tests__/developer-schema.unit.spec.ts

import { z } from "zod"
import { DeveloperBand, BootstrapMode } from "../models"

const BandValues = Object.values(DeveloperBand) as [string, ...string[]]
const BootstrapValues = Object.values(BootstrapMode) as [string, ...string[]]

const CreateDeveloperSchema = z.object({
  clickup_user_id: z.string().min(1),
  email: z.string().email(),
  full_name: z.string().min(1),
  current_band: z.enum(BandValues),
  target_band: z.enum(BandValues),
  joined_date: z.string().datetime(),
  bootstrap_mode: z.enum(BootstrapValues),
  github_username: z.string().nullable().optional(),
})

const valid = {
  clickup_user_id: "cu_1",
  email: "a@cidroy.com",
  full_name: "Avinash",
  current_band: "sde2",
  target_band: "sde3",
  joined_date: "2024-01-15T00:00:00.000Z",
  bootstrap_mode: "new_hire",
}

describe("CreateDeveloperSchema", () => {
  it("accepts valid payload", () => {
    expect(() => CreateDeveloperSchema.parse(valid)).not.toThrow()
  })

  it("rejects invalid email", () => {
    expect(() =>
      CreateDeveloperSchema.parse({ ...valid, email: "not-an-email" })
    ).toThrow(z.ZodError)
  })

  it("rejects invalid current_band", () => {
    expect(() =>
      CreateDeveloperSchema.parse({ ...valid, current_band: "junior" })
    ).toThrow(z.ZodError)
  })

  it.each(Object.values(DeveloperBand))("accepts valid band: %s", (band) => {
    expect(() =>
      CreateDeveloperSchema.parse({ ...valid, current_band: band })
    ).not.toThrow()
  })

  it("accepts null github_username", () => {
    const result = CreateDeveloperSchema.parse({ ...valid, github_username: null })
    expect(result.github_username).toBeNull()
  })
})
```

### 10.3 Unit test — workflow step with compensation

```typescript
// src/modules/mimir/__tests__/onboard-developer.unit.spec.ts

describe("createDeveloperStep — compensation", () => {
  it("deletes developer when compensation is triggered", async () => {
    const mockService = {
      createMimirDevelopers: jest.fn().mockResolvedValue({ id: "dev_1" }),
      deleteMimirDevelopers: jest.fn().mockResolvedValue(undefined),
    }

    // Simulate: step ran, returned dev_1, then later step failed
    // compensation should delete dev_1
    const compensationInput = "dev_1"
    const container = { resolve: () => mockService }

    // Call compensation directly (as Medusa would on rollback)
    await compensation(compensationInput, { container } as any)

    expect(mockService.deleteMimirDevelopers).toHaveBeenCalledWith(["dev_1"])
  })
})
```

### 10.4 Integration test (full API cycle)

```typescript
// integration-tests/http/mimir-developers.spec.ts

const BASE = "http://localhost:9000"
let token: string
let createdId: string

beforeAll(async () => {
  const res = await fetch(`${BASE}/auth/admin/emailpass`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "mark@cidroy.com", password: "ChangeMe123!" }),
  })
  token = (await res.json()).token
})

it("creates then retrieves a developer", async () => {
  const createRes = await fetch(`${BASE}/admin/mimir/developers`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      clickup_user_id: `cu_test_${Date.now()}`,
      email: `test_${Date.now()}@cidroy.com`,
      full_name: "Integration Test Dev",
      current_band: "sde1",
      target_band: "sde2",
      joined_date: "2024-01-15T00:00:00.000Z",
      bootstrap_mode: "new_hire",
    }),
  })

  expect(createRes.status).toBe(201)
  const { developer } = await createRes.json()
  createdId = developer.id

  const getRes = await fetch(`${BASE}/admin/mimir/developers/${createdId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  expect(getRes.status).toBe(200)
  const body = await getRes.json()
  expect(body.developer.id).toBe(createdId)
  expect(body.developer.full_name).toBe("Integration Test Dev")
})
```

### 10.5 Running tests

```bash
# Unit tests (no external services needed)
pnpm test:unit
pnpm test:unit -- --testPathPattern developer-schema

# Via Docker
docker compose run --rm test-runner developer-schema

# Integration tests (requires running services)
pnpm test:integration:http
```

---

## 11. Complete Checklist

Use this for every new resource in any module.

### Models
```
☐ Core entity named (singular noun, PascalCase class, snake_case table name)
☐ Natural unique key marked .unique()
☐ Status enum defined as const object + state machine drawn
☐ Required / nullable / system-managed fields classified
☐ Money fields use bigNumber(), not number()
☐ Searchable/filterable columns marked .searchable()
☐ JSON fields only for non-queryable data
☐ Cross-module FK → module link, not column
☐ created_at / updated_at / deleted_at NOT declared (Medusa auto-adds)
```

### Services
```
☐ Extends MedusaService with all models registered
☐ Only custom methods that go beyond generated CRUD
☐ No cross-module calls inside any service method
☐ No HTTP types (req/res) anywhere
☐ Domain errors thrown as plain Error (caught by workflow or route)
☐ State validation before mutation, not caught from DB constraint
```

### Workflows
```
☐ Decision made: workflow justified? (multi-module / side effects / rollback needed)
☐ Validation step is first — throws before any DB write
☐ Each mutating step has a compensation function
☐ Compensation receives ID(s) via StepResponse second argument
☐ Event emission step is last (no compensation for events)
☐ Workflow exported from src/workflows/{module}/index.ts
☐ Route passes metadata: { user_id, ip, user_agent } to workflow input
```

### Routes
```
☐ Model read — required / optional / system-managed classified
☐ Full CRUD surface mapped (method + path + service/workflow)
☐ Non-CRUD actions identified — own route or PUT?
☐ Response shapes defined for all endpoints
☐ Zod schemas for create, update (all optional), list query
☐ Error taxonomy mapped (Zod, 404, 409, state, throw rest)
☐ File structure: route.ts for list+create, [id]/route.ts for single+update+delete
```

### Middleware (src/api/middlewares.ts)
```
☐ ROUTE_RESOURCE_MAP: URL prefix → Cerbos resource kind
☐ getResourceIdFromPath: :id extraction updated for this path pattern
☐ recordKeys: singular response key added (e.g., "developer")
☐ Three matcher blocks: auth + field-filter(GET) + field-validate(PUT/PATCH)
```

### Testing
```
☐ Unit: schema valid input passes
☐ Unit: schema invalid cases (missing required, bad enum, bad email) throw ZodError
☐ Unit: handler returns correct shape on happy path
☐ Unit: handler does NOT call service on validation failure
☐ Unit: workflow compensation deletes created records on failure
☐ Integration: create + retrieve cycle passes end-to-end
```

### Authorization
```
☐ policy/index.ts resourceKind matches ROUTE_RESOURCE_MAP value exactly
☐ fieldFilterMiddleware module string matches fieldDefModule in seeder
☐ All single-record response keys in recordKeys
☐ pnpm cerbos:seed run after policy change
☐ pnpm check:policies passes
```

---

## Related Docs

- [Module Creation Guide](./modules/MODULE-CREATION-GUIDE.md) — full module setup from scratch (folder structure, migration, seeder)
- [Modification Guide](./MODIFICATION-GUIDE.md) — adding fields to existing models
- [Unit Testing Guide](./UNIT-TESTING.md) — test infrastructure, jest config, Docker test runner
- [Cerbos Guide](./CERBOS.md) — policy authoring reference
- [Field-Level Auth](./permissions/FIELD-LEVEL-AUTH.md) — how fieldFilterMiddleware works internally
