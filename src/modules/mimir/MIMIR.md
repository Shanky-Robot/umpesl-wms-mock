# Mimir Module

Mimir is the AI-assisted project management layer of the Cortex system. Its first feature is **FRD Ingestion** — taking a Functional Requirements Document from any supported source (Google Docs, Confluence, ClickUp Docs, PDF, or direct paste), indexing it into the Nerve RAG system, and emitting a domain event so downstream workflows can decompose it into actionable ClickUp tasks.

---

## ⚠️ Architecture (2026 refactor): Mimir is a Medusa **plugin**

Mimir's backend was extracted from this repo (`cortex-base/src/modules/mimir`) into a
standalone, locally-developed Medusa **plugin package**, `@cortex/mimir`, living at
`../../mimir-plugin` (sibling to `cortex-base`, yalc-linked, **not** published to any
registry). The **frontend/admin screens stay in cortex-base** (`src/admin/routes/mimir/`).

**See [`../../../../mimir-plugin/IMPLEMENTATION.md`](../../../../mimir-plugin/IMPLEMENTATION.md)
for the migration write-up, the yalc dev loop, and the manual steps to run this locally.**

### What moved into the plugin (`@cortex/mimir`)

| In the plugin | Old cortex-base path |
|---|---|
| Module: models, service, index, types, migrations | `src/modules/mimir/{models,service.ts,index.ts,types.ts,migrations}` |
| Source adapters (decoupled from `lib/env` → module options) | `src/modules/mimir/sources` |
| Ingest workflow (emit-step → `frdIngested` hook) | `src/workflows/mimir/ingest-frd.ts` |
| Admin API routes (own error helper) | `src/api/admin/mimir/**` |

### What stays in cortex-base (host-owned)

| Stays here | Path | Why |
|---|---|---|
| Enforced Cerbos policy | `src/modules/mimir/policy/index.ts` | App owns authorization; registered in `src/lib/cerbos/policy-registry.ts` |
| `MimirDeveloper ↔ User` link | `src/links/mimir-links.ts` | Links to `@medusajs/user` (app concern) |
| Notification subscriber | `src/subscribers/mimir-frd-ingested.ts` | Glued to `notify()`/Novu |
| **`frdIngested` hook handler** | `src/workflows/hooks/mimir-frd-ingested.ts` | Writes `mimir.frd.ingested` to event store + outbox |
| Middleware wiring | `src/api/middlewares.ts` (`/admin/mimir*`) | Cerbos + field filters |
| Notification permission map | `src/lib/notification-permission-map.ts` | `mimir.frd.*` entries |
| Env validation + forwarding | `src/lib/env.ts` → `medusa-config.ts` `plugins[].options` | App validates creds, forwards as options |

### Event boundary (the key seam)

The plugin no longer emits domain events. Its workflow fires a **`frdIngested` hook**
after saving the draft; cortex-base's hook handler
(`src/workflows/hooks/mimir-frd-ingested.ts`) does the transactional event-store write,
which drives the **unchanged** BullMQ → EventBus → subscriber → Novu chain. So the
end-to-end runtime behaviour (Section 9) is identical to the pre-plugin implementation.

> **Path note:** unless a row above says "cortex-base", file paths elsewhere in this
> document now live **inside the plugin** (`mimir-plugin/`). The data-model, event,
> API, and flow descriptions below remain accurate.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Data Models](#2-data-models)
3. [Types and Events](#3-types-and-events)
4. [Source Adapters](#4-source-adapters)
5. [Workflow: ingest-frd](#5-workflow-ingest-frd)
6. [API Routes](#6-api-routes)
7. [Event Subscriber](#7-event-subscriber)
8. [Environment Variables](#8-environment-variables)
9. [End-to-End Flow](#9-end-to-end-flow)
10. [Error Handling](#10-error-handling)

---

## 1. Architecture Overview

```
POST /admin/mimir/frd
        │
        ▼
  ingestFrdWorkflow (Medusa Workflow)
        │
        ├─ Step 1: validate-ingest-frd-input
        │         Checks env vars and required fields per source type
        │
        ├─ Step 2: fetch-frd-content
        │         Calls the source adapter → returns { title, markdown }
        │         ┌─────────────────────────────────────┐
        │         │  google-docs.ts  → Google Docs API  │
        │         │  confluence.ts   → Confluence REST  │
        │         │  clickup.ts      → ClickUp API v3   │
        │         │  pdf.ts          → pdf-parse v2     │
        │         │  paste.ts        → normalize text   │
        │         └─────────────────────────────────────┘
        │
        ├─ Step 3: nerve-ingest-frd-content
        │         Converts markdown → base64
        │         POST to nerve RAG (ingestBase64)
        │         Returns { file_id, summary, keywords }
        │         Compensation: nerve.documents.delete(file_id)
        │
        ├─ Step 4: save-mimir-frd-draft
        │         Persists MimirFrdDraft row in DB
        │         Sets nerve_file_id, nerve_summary, nerve_keywords
        │         Compensation: mimirService.deleteMimirFrdDrafts([id])
        │
        └─ Step 5: emit-frd-ingested-event
                  Writes mimir.frd.ingested to event store + outbox
                  BullMQ worker dispatches to Medusa EventBus
                        │
                        ▼
              mimir-frd-ingested subscriber
              → notifies all admin users (minus the PM)
```

**Key services:**
- `@cortex/nerve` — Mastra-based AI/RAG server client (runs at `NERVE_URL`)
- `MIMIR_MODULE` ("mimir") — Medusa module with all Mimir data models
- Event store + outbox — custom transactional event system (same as POM)

---

## 2. Data Models

All models are declared with Medusa DML (`model.define`). Migrations are auto-generated via `pnpm exec medusa db:generate mimir`.

### MimirFrdDraft

Primary entity for the FRD ingestion feature.

| Field | Type | Description |
|---|---|---|
| `id` | `string` (ULID) | Primary key |
| `pm_developer_id` | `string` | ID of the `MimirDeveloper` who submitted this FRD |
| `source_type` | `enum` | `google_doc \| confluence \| clickup_doc \| pdf \| paste` |
| `source_url` | `string \| null` | Original URL (null for pdf and paste sources) |
| `source_content` | `text` | Full markdown content fetched from the source |
| `target_folder_id` | `string` | ClickUp folder ID where tasks will be created |
| `target_module_id` | `string \| null` | Optional existing ClickUp module to attach under |
| `status` | `enum` | See status lifecycle below |
| `committed_at` | `datetime \| null` | Set when tasks are pushed to ClickUp |
| `nerve_file_id` | `string \| null` | Nerve RAG file ID — set after successful ingestion |
| `nerve_summary` | `text \| null` | Auto-extracted summary from nerve |
| `nerve_keywords` | `json \| null` | `string[]` of keywords extracted by nerve |
| `metadata` | `json \| null` | PM-supplied context (phase, project code, instructions) |
| `created_at` | `datetime` | Auto-managed by Medusa |
| `updated_at` | `datetime` | Auto-managed by Medusa |

**Status lifecycle:**

```
drafting ──► ready_for_review ──► committing ──► committed
    │                │
    └────────────────┴──► abandoned
                         (via DELETE /admin/mimir/frd/:id)
    
    Any status ──► failed
                  (set by workflow compensation or error handler)
```

### MimirDeveloper

Represents a PM or developer in the system.

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Primary key |
| `clickup_user_id` | `string` | ClickUp user ID |
| `email` | `string` | Medusa login email (used for notification lookup) |
| `full_name` | `string` | Display name |
| `current_band` | `enum` | `intern \| sde1 \| sde2 \| sde3 \| senior_sde \| tech_lead \| head_of_eng \| cto` |
| `target_band` | `enum` | Same enum — target growth band |
| `joined_date` | `datetime` | When the developer joined |
| `bootstrap_mode` | `enum` | `new_hire \| existing_no_data \| existing_with_history` |
| `github_username` | `string \| null` | Optional GitHub handle |
| `status` | `enum` | `active \| inactive \| on_leave` |

### Other Models

| Model | Purpose |
|---|---|
| `MimirSkillScore` | Tracks skill scores per developer per axis (SkillAxis enum) |
| `MimirTaskTemplate` | Reusable templates per task type (backend, frontend, bug, etc.) |
| `MimirFrdDecompositionOutput` | Versioned AI decomposition tree — one row per decomposition run |
| `MimirFrdPmEdit` | Append-only PM edit log for FRD changes |
| `MimirTaskOutcome` | Sprint outcome data per ClickUp task |
| `MimirNotificationPreference` | Per-developer notification settings |
| `MimirAuditLog` | Immutable audit trail for all Mimir mutations |

---

## 3. Types and Events

**File:** `src/modules/mimir/types.ts`

### MIMIR_EVENTS

```ts
MIMIR_EVENTS.FRD_INGESTED   = "mimir.frd.ingested"
MIMIR_EVENTS.FRD_DECOMPOSED = "mimir.frd.decomposed"
MIMIR_EVENTS.FRD_COMMITTED  = "mimir.frd.committed"
MIMIR_EVENTS.FRD_FAILED     = "mimir.frd.failed"
```

All event types follow the `<module>.<entity>.<action>` convention required by the event store.

### IngestFrdInput (discriminated union)

```ts
type IngestFrdInput =
  | { source_type: "google_doc";   source_url: string;  pm_developer_id: string; target_folder_id: string; target_module_id?: string; metadata?: Record<string, unknown> }
  | { source_type: "confluence";   source_url: string;  pm_developer_id: string; target_folder_id: string; ... }
  | { source_type: "clickup_doc";  source_url: string;  pm_developer_id: string; target_folder_id: string; ... }
  | { source_type: "pdf";          file_base64: string; file_name: string; pm_developer_id: string; target_folder_id: string; ... }
  | { source_type: "paste";        content: string;     pm_developer_id: string; target_folder_id: string; ... }
```

### IngestFrdOutput

```ts
type IngestFrdOutput = {
  frd_draft_id:  string
  nerve_file_id: string
  status:        "ready_for_review"
  title:         string
  summary:       string | null
  keywords:      string[]
}
```

### Event Payloads

```ts
type FrdIngestedPayload = {
  frd_draft_id:    string
  nerve_file_id:   string
  source_type:     "google_doc" | "confluence" | "clickup_doc" | "pdf" | "paste"
  pm_developer_id: string
  title:           string
}

type FrdDecomposedPayload = { frd_draft_id: string; decomposition_output_id: string; version: number }
type FrdCommittedPayload  = { frd_draft_id: string; committed_at: string; clickup_task_ids: string[] }
type FrdFailedPayload     = { frd_draft_id: string; error_message: string; step: "ingestion" | "decomposition" | "commit" }
```

---

## 4. Source Adapters

**Directory:** `src/modules/mimir/sources/`

All adapters return `SourceResult`:

```ts
type SourceResult = {
  title:       string
  markdown:    string
  source_url?: string
}
```

### google-docs.ts — `fetchGoogleDoc(sourceUrl)`

Authenticates with a GCP service account via RS256 JWT → OAuth2 token, then calls the Google Docs API (`GET /v1/documents/{docId}`). Converts the document's structural elements to markdown (headings H1–H6, bold/italic/strikethrough, links, bullet lists, numbered lists, tables).

**Required env:** `GOOGLE_SERVICE_ACCOUNT_JSON` (full JSON string of the service account key file)

**URL format supported:** `https://docs.google.com/document/d/{docId}/edit`

### confluence.ts — `fetchConfluencePage(sourceUrl)`

Calls `GET {base}/rest/api/content/{pageId}?expand=body.storage,title` with Basic auth (`email:token`). Converts Confluence storage-format XML to markdown (headings, inline formatting, code macros, lists, tables, HTML entities).

**Required env:** `CONFLUENCE_EMAIL`, `CONFLUENCE_API_TOKEN`

**Optional env:** `CONFLUENCE_BASE_URL` (auto-extracted from URL if not set)

**URL formats supported:**
- `https://{domain}.atlassian.net/wiki/spaces/{space}/pages/{pageId}/{title}`
- `https://{domain}.atlassian.net/wiki/display/{space}/{title}?pageId={id}`

### clickup.ts — `fetchClickUpDoc(sourceUrl)`

Calls ClickUp API v3:
1. `GET /api/v3/workspaces/{workspaceId}/docs/{docId}` — doc metadata + title
2. `GET /api/v3/workspaces/{workspaceId}/docs/{docId}/pages` — all pages

Converts each page's HTML content to markdown and joins them with `---` separators.

**Required env:** `CLICKUP_API_TOKEN`

**Optional env:** `CLICKUP_WORKSPACE_ID` (extracted from URL when using the full `/v/dc/` format)

**URL formats supported:**
- `https://app.clickup.com/{workspaceId}/v/dc/{docId}/{viewId}`
- `https://app.clickup.com/doc/{docId}`
- `https://sharing.clickup.com/d/{docId}/{slug}`

### pdf.ts — `parsePdf(fileBase64, fileName)`

Decodes the base64 PDF, passes the buffer to `pdf-parse` v2 (`new PDFParse({ data }).getText()`), then applies heuristic text-to-markdown conversion:
- ALL-CAPS short lines → `## heading`
- `1. ` / `1) ` numbered lines → ordered list items
- `• ` / `- ` / `* ` bullet lines → unordered list items
- Title derived from the first short non-sentence line, or the filename

### paste.ts — `normalizePaste(content)`

Auto-detects markdown vs plain text by counting signal patterns (`#` headings, `**bold**`, `[links](url)`, etc.). Requires ≥ 2 signals to classify as markdown. Plain text receives the same heuristic conversion as PDF. Title is extracted from the first `#` heading or first short line.

---

## 5. Workflow: ingest-frd

**File:** `src/workflows/mimir/ingest-frd.ts`

**Workflow ID:** `"ingest-frd"`

**Input type:**

```ts
interface IngestFrdWorkflowInput {
  frd:            IngestFrdInput    // discriminated union — one per source type
  event_metadata: EventMetadata     // { user_id, ip, user_agent, correlation_id }
}
```

### Steps

| # | Step ID | Side effects | Compensation |
|---|---|---|---|
| 1 | `validate-ingest-frd-input` | None | None |
| 2 | `fetch-frd-content` | External HTTP to source API | None (read-only) |
| 3 | `nerve-ingest-frd-content` | Creates nerve RAG file | `nerveService.documents.delete(file_id)` |
| 4 | `save-mimir-frd-draft` | Inserts DB row | `mimirService.deleteMimirFrdDrafts([id])` |
| 5 | `emit-frd-ingested-event` | Writes event store + outbox row | None |

**Compensation order** (if step 4 fails after step 3 succeeds): the nerve RAG file is deleted automatically — no orphaned files in the vector store.

### Invoking the workflow from a route

```ts
const { result } = await ingestFrdWorkflow(req.scope).run({
  input: {
    frd: body as IngestFrdInput,
    event_metadata: {
      user_id:        req.auth_context?.actor_id ?? "unknown",
      ip:             req.ip ?? "unknown",
      user_agent:     req.headers["user-agent"] ?? "unknown",
      correlation_id: req.requestId ?? "unknown",
    },
  },
})
// result: IngestFrdOutput
```

---

## 6. API Routes

Base path: `/admin/mimir/frd`

All routes are protected by `cortexAuthorizationMiddleware` (via the `/admin/mimir*` matcher in `middlewares.ts`). The Cerbos resource is `mimir_frd_draft`.

### POST /admin/mimir/frd

Ingests a new FRD. Runs `ingestFrdWorkflow` synchronously and returns when the document is indexed in nerve.

**Request body** (discriminated by `source_type`):

```jsonc
// Google Doc
{ "source_type": "google_doc", "source_url": "https://docs.google.com/document/d/...", "pm_developer_id": "dev_01...", "target_folder_id": "...", "target_module_id": "...", "metadata": {} }

// Confluence
{ "source_type": "confluence", "source_url": "https://myteam.atlassian.net/wiki/spaces/ENG/pages/123456/Title", ... }

// ClickUp Doc
{ "source_type": "clickup_doc", "source_url": "https://app.clickup.com/9999/v/dc/doc123/view456", ... }

// PDF
{ "source_type": "pdf", "file_base64": "<base64 string>", "file_name": "spec.pdf", ... }

// Paste
{ "source_type": "paste", "content": "# My FRD\n\nSection 1...", ... }
```

**Response `201`:**

```json
{
  "frd_draft": {
    "frd_draft_id":  "01J...",
    "nerve_file_id": "file_...",
    "status":        "ready_for_review",
    "title":         "Extracted document title",
    "summary":       "Auto-generated summary from nerve",
    "keywords":      ["auth", "payments", "dashboard"]
  }
}
```

**Error responses:**

| Code | Condition |
|---|---|
| 400 | Zod validation failure (missing required field) |
| 422 | Source returned empty content |
| 502 | External source API error (Google/Confluence/ClickUp unreachable) |

---

### GET /admin/mimir/frd

List FRD drafts with optional filters.

**Query params:**

| Param | Type | Description |
|---|---|---|
| `pm_developer_id` | string | Filter by submitting developer |
| `source_type` | enum | `google_doc \| confluence \| clickup_doc \| pdf \| paste` |
| `status` | enum | `drafting \| ready_for_review \| committing \| committed \| abandoned \| failed` |
| `limit` | int (1–100) | Default: 20 |
| `offset` | int | Default: 0 |

**Response `200`:**

```json
{
  "frd_drafts": [ { "id": "...", "title": "...", "status": "ready_for_review", ... } ],
  "count": 42,
  "limit": 20,
  "offset": 0
}
```

---

### GET /admin/mimir/frd/:id

Retrieve a single FRD draft by ID.

**Response `200`:**

```json
{ "frd_draft": { "id": "...", "source_type": "google_doc", "nerve_file_id": "...", ... } }
```

**Response `404`:** Draft not found.

---

### DELETE /admin/mimir/frd/:id

Marks the draft as `abandoned`. Does **not** hard-delete the row (audit trail preservation). Does **not** delete the nerve file (the document can be re-submitted).

**Response `200`:**

```json
{ "id": "01J...", "status": "abandoned" }
```

**Response `422`:** Cannot abandon a draft already in `committed` or `abandoned` status.

---

## 7. Event Subscriber

**File:** `src/subscribers/mimir-frd-ingested.ts`

Listens for `mimir.frd.ingested` on the Medusa EventBus (dispatched by the outbox worker after the workflow commits).

**Behaviour:**
1. Resolves the `MimirDeveloper` by `pm_developer_id` → gets `email` and `full_name`
2. Looks up the Medusa user by email to get their `actor_id` (for actor exclusion)
3. Calls `notify()` to broadcast to all admin users (minus the PM who submitted)

**Notification payload:**

```ts
{
  frdDraftId:  string   // deepLink: /mimir/frd/{id}
  sourceType:  string   // "google_doc", "pdf", etc.
  sourceLabel: string   // "Google Doc", "PDF", etc.
  title:       string   // document title
  title_text:  string   // e.g. "Alice ingested FRD: Payment Gateway Spec"
  description: string   // "Source: Google Doc · Ready for AI decomposition"
  actor:       { name, initials } | undefined
}
```

**Permission map entry** (`src/lib/notification-permission-map.ts`):

```ts
"mimir.frd.ingested":   { label: "FRD ingested and ready for review",  cerbosResource: { kind: "mimir_frd_draft", action: "read" }, source: "event-bus", domain: "Mimir" }
"mimir.frd.decomposed": { label: "FRD decomposition complete",          cerbosResource: ..., source: "event-bus", domain: "Mimir" }
"mimir.frd.committed":  { label: "FRD tasks committed to ClickUp",      cerbosResource: ..., source: "event-bus", domain: "Mimir" }
"mimir.frd.failed":     { label: "FRD processing failed",               cerbosResource: ..., source: "event-bus", domain: "Mimir" }
```

---

## 8. Environment Variables

Add all of these to your `.env` file. New Mimir-specific vars are marked with ★.

| Variable | Required | Default | Description |
|---|---|---|---|
| `NERVE_URL` | Yes (in practice) | `http://localhost:4111` | Base URL of the nerve-headless server |
| `NERVE_API_KEY` | No | — | API key for nerve (if configured) |
| ★ `GOOGLE_SERVICE_ACCOUNT_JSON` | When using `google_doc` | — | Full JSON string of a GCP service account key file. The service account must have `Google Docs API (read-only)` scope. |
| ★ `CONFLUENCE_BASE_URL` | No | Auto-extracted from URL | e.g. `https://myteam.atlassian.net/wiki` |
| ★ `CONFLUENCE_EMAIL` | When using `confluence` | — | Atlassian account email |
| ★ `CONFLUENCE_API_TOKEN` | When using `confluence` | — | Atlassian API token (generate at id.atlassian.com) |
| ★ `CLICKUP_API_TOKEN` | When using `clickup_doc` | — | ClickUp personal API token or OAuth token |
| ★ `CLICKUP_WORKSPACE_ID` | When URL doesn't include workspace ID | — | Numeric ClickUp workspace/team ID |

### Obtaining credentials

**Google service account:**
1. GCP Console → IAM & Admin → Service Accounts → Create
2. Grant `roles/docs.viewer` (or narrower read access)
3. Keys tab → Add Key → JSON → download
4. Set `GOOGLE_SERVICE_ACCOUNT_JSON` to the entire file contents (one-liner or multiline)

**Confluence API token:**
1. id.atlassian.com → Security → API tokens → Create
2. Set `CONFLUENCE_EMAIL` to your Atlassian login email

**ClickUp API token:**
1. ClickUp Settings → Apps → API Token → Generate

---

## 9. End-to-End Flow

### Example: ingest a Google Doc

```bash
curl -X POST http://localhost:9000/admin/mimir/frd \
  -H "Authorization: Bearer <jwt>" \
  -H "Content-Type: application/json" \
  -d '{
    "source_type": "google_doc",
    "source_url": "https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms/edit",
    "pm_developer_id": "dev_01JXXXXXXXXXXXXXXXXXXXXXXX",
    "target_folder_id": "90120000001",
    "metadata": { "phase": "phase-1", "project_code": "PAY" }
  }'
```

**What happens:**
1. Zod validates the body
2. `fetchGoogleDoc()` fetches the document and converts it to markdown
3. `nerveService.rag.ingestBase64()` indexes the markdown into the vector store — returns `file_id`, `summary`, `keywords`
4. A `mimir_frd_draft` row is created with status `ready_for_review`
5. `mimir.frd.ingested` is written to the event store + outbox
6. BullMQ dispatches the event → `mimir-frd-ingested` subscriber fires → all admins are notified

### Example: ingest a PDF

```bash
curl -X POST http://localhost:9000/admin/mimir/frd \
  -H "Authorization: Bearer <jwt>" \
  -H "Content-Type: application/json" \
  -d '{
    "source_type": "pdf",
    "file_base64": "<base64 encoded PDF bytes>",
    "file_name": "payment-gateway-spec.pdf",
    "pm_developer_id": "dev_01J...",
    "target_folder_id": "90120000001"
  }'
```

### Query recent FRDs

```bash
curl "http://localhost:9000/admin/mimir/frd?status=ready_for_review&limit=10" \
  -H "Authorization: Bearer <jwt>"
```

### Abandon a draft

```bash
curl -X DELETE http://localhost:9000/admin/mimir/frd/01JXXXXXXXX \
  -H "Authorization: Bearer <jwt>"
```

---

## 10. Error Handling

### Workflow compensation

If any step after Step 2 fails:

| Failed step | What gets rolled back |
|---|---|
| Step 4 (save DB) | Nerve file deleted via `documents.delete(file_id)` |
| Step 5 (emit event) | DB row deleted, nerve file deleted |

### Route-level errors

| Scenario | HTTP status | `ApiErrorCode` |
|---|---|---|
| Missing required field | 400 | `VALIDATION_ERROR` |
| Source URL invalid format | 400 | `VALIDATION_ERROR` |
| Source returned empty content | 422 | `VALIDATION_ERROR` |
| External source API unreachable | 502 | `SERVICE_UNAVAILABLE` |
| env var missing for source type | 502 | `SERVICE_UNAVAILABLE` |
| FRD draft not found | 404 | `RESOURCE_NOT_FOUND` |
| Cannot abandon committed draft | 422 | `INVALID_STATE` |

### Logging

All workflow and subscriber errors are logged via Winston (`src/lib/logger.ts`). The nerve ingestion step's failure is captured by Medusa's workflow error handler — you can inspect failed workflow runs via `GET /admin/workflows-executions`.
