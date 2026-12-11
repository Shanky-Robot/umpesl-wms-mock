# Nerve API Routes

REST API for managing dynamic AI agents and tools powered by [nerve-headless](https://github.com/cidroy/nerve-headless) (Mastra-based).

All routes live under `/admin/nerve/` and are protected by Medusa's admin authentication.

---

## Architecture

```
cortex-base (this repo)
  └── /admin/nerve/*          ← these routes (CRUD + invoke)
        ↕  HTTP
nerve-headless (Mastra @ :4111)
  ├── /nerve/agents           ← agent registry
  ├── /nerve/tools            ← tool registry
  └── /api/agents/:id/generate ← LLM invocation
```

**How tools work**: When an agent decides to call a tool, nerve POSTs the input JSON
to the tool's `callbackUrl` (a route you own in cortex-base) and returns the JSON
response to the agent as the tool result.

---

## Environment Variables

| Variable        | Default                  | Description                        |
|-----------------|--------------------------|------------------------------------|
| `NERVE_URL`     | `http://localhost:4111`  | nerve-headless server URL          |
| `NERVE_API_KEY` | —                        | Bearer token for nerve-headless    |

Register the module in `medusa-config.ts`:

```ts
import { NERVE_MODULE } from "@cortex/nerve"

// inside modules: [...]
{
  resolve: "@cortex/nerve",
  options: {
    nerve_url: process.env.NERVE_URL ?? "http://localhost:4111",
    nerve_api_key: process.env.NERVE_API_KEY,
  },
}
```

---

## Agents

### List agents

```
GET /admin/nerve/agents
```

**Response**
```json
{
  "agents": [
    {
      "id": "po-review-agent",
      "name": "Purchase Order Review Agent",
      "instructions": "You help review purchase orders...",
      "model": "claude-sonnet-4-20250514",
      "toolIds": ["lookup-vendor"],
      "createdAt": "2025-06-29T10:00:00.000Z",
      "updatedAt": "2025-06-29T10:00:00.000Z"
    }
  ]
}
```

---

### Create agent

```
POST /admin/nerve/agents
```

**Body**

| Field          | Type       | Required | Description                                        |
|----------------|------------|----------|----------------------------------------------------|
| `id`           | `string`   | ✓        | Unique identifier — used in the generate URL       |
| `name`         | `string`   | ✓        | Human-readable label                               |
| `instructions` | `string`   | ✓        | System prompt describing the agent's behaviour     |
| `model`        | `string`   |          | LLM model ID (defaults to server config)           |
| `toolIds`      | `string[]` |          | IDs of tools to bind (must be created first)       |

**Example**
```json
{
  "id": "po-review-agent",
  "name": "Purchase Order Review Agent",
  "instructions": "You are a procurement assistant. When given a PO you: 1) Look up the vendor, 2) Assess risk based on status and payment terms, 3) Return: approve / hold / escalate.",
  "model": "claude-sonnet-4-20250514",
  "toolIds": ["lookup-vendor", "check-budget"]
}
```

**Response** `201`
```json
{
  "agent": {
    "id": "po-review-agent",
    "name": "Purchase Order Review Agent",
    "message": "Agent registered successfully"
  }
}
```

> The agent is available **immediately** — no restart needed.

---

### Get agent

```
GET /admin/nerve/agents/:id
```

**Response**
```json
{
  "agent": {
    "id": "po-review-agent",
    "name": "Purchase Order Review Agent",
    "instructions": "...",
    "model": "claude-sonnet-4-20250514",
    "toolIds": ["lookup-vendor"],
    "createdAt": "2025-06-29T10:00:00.000Z",
    "updatedAt": "2025-06-29T10:00:00.000Z"
  }
}
```

---

### Update agent

```
PUT /admin/nerve/agents/:id
```

Send any subset of `{ name, instructions, model, toolIds }`. Re-registers with Mastra instantly.

**Example** — swap model and add a tool:
```json
{
  "model": "claude-opus-4-20250514",
  "toolIds": ["lookup-vendor", "check-budget", "send-slack-alert"]
}
```

---

### Delete agent

```
DELETE /admin/nerve/agents/:id
```

**Response**
```json
{ "id": "po-review-agent", "deleted": true }
```

---

### Invoke (generate) an agent

```
POST /admin/nerve/agents/:id/generate
```

Proxies to Mastra's `/api/agents/:id/generate`. The agent reasons over your messages,
calls any bound tools automatically, and returns the final text.

**Body**

| Field        | Type        | Required | Description                                           |
|--------------|-------------|----------|-------------------------------------------------------|
| `messages`   | `Message[]` | ✓        | Conversation turns `{ role, content }`                |
| `threadId`   | `string`    |          | Enables memory — pass the same ID to continue a chat  |
| `resourceId` | `string`    |          | Scopes memory to a user/entity (e.g. a user ID)       |

`role` must be `"user"`, `"assistant"`, or `"system"`.

**Single-turn example**
```json
{
  "messages": [
    { "role": "user", "content": "Review PO-2025-001 for vendor Acme Corp" }
  ]
}
```

**Multi-turn (with memory)**
```json
{
  "messages": [
    { "role": "user", "content": "What risks did you find?" }
  ],
  "threadId": "thread_abc123",
  "resourceId": "usr_789"
}
```

**Response**
```json
{
  "text": "Based on the vendor record, PO-2025-001 carries medium risk. Acme Corp is approved but on credit hold. Recommendation: hold pending finance sign-off.",
  "toolResults": [
    {
      "toolName": "lookup-vendor",
      "result": { "name": "Acme Corp", "status": "credit-hold", "payment_terms": "NET60" }
    }
  ],
  "usage": {
    "promptTokens": 512,
    "completionTokens": 128,
    "totalTokens": 640
  }
}
```

**From the frontend:**
```ts
const res = await fetch("/admin/nerve/agents/po-review-agent/generate", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  credentials: "include",
  body: JSON.stringify({
    messages: [{ role: "user", content: "Review PO-2025-001" }],
    threadId: "thread_abc123",
    resourceId: currentUser.id,
  }),
})
const { text, toolResults } = await res.json()
```

---

## Tools

Tools are HTTP-callback endpoints. When a bound agent decides to call a tool, nerve
POSTs the input JSON to `callbackUrl` and returns whatever JSON your route responds with.

### List tools

```
GET /admin/nerve/tools
```

**Response**
```json
{
  "tools": [
    {
      "id": "lookup-vendor",
      "description": "Returns vendor name and payment terms for a given vendor_id",
      "callbackUrl": "https://your-app.com/admin/nerve-callbacks/lookup-vendor",
      "inputFields": [{ "name": "vendor_id", "type": "string", "required": true }],
      "outputFields": [{ "name": "name", "type": "string" }, { "name": "payment_terms", "type": "string" }],
      "createdAt": "2025-06-29T10:00:00.000Z",
      "updatedAt": "2025-06-29T10:00:00.000Z"
    }
  ]
}
```

---

### Create tool

```
POST /admin/nerve/tools
```

**Body**

| Field          | Type          | Required | Description                                          |
|----------------|---------------|----------|------------------------------------------------------|
| `id`           | `string`      | ✓        | Unique tool identifier                               |
| `description`  | `string`      | ✓        | What the tool does — this is shown verbatim to the LLM |
| `callbackUrl`  | `string`      | ✓        | URL nerve will POST to when the agent calls this tool |
| `inputFields`  | `ToolField[]` | ✓        | At least one field                                   |
| `outputFields` | `ToolField[]` |          | Documents the response schema                        |

**ToolField shape**

```ts
{
  name: string
  type: "string" | "number" | "boolean" | "object" | "array"
  required?: boolean
  description?: string
}
```

**Example**
```json
{
  "id": "lookup-vendor",
  "description": "Looks up a vendor by ID and returns their approval status and payment terms. Use this before recommending approval on any purchase order.",
  "callbackUrl": "https://your-app.com/admin/nerve-callbacks/lookup-vendor",
  "inputFields": [
    { "name": "vendor_id", "type": "string", "required": true, "description": "The vendor UUID" }
  ],
  "outputFields": [
    { "name": "name",          "type": "string" },
    { "name": "status",        "type": "string" },
    { "name": "payment_terms", "type": "string" }
  ]
}
```

**Response** `201`
```json
{ "tool": { "id": "lookup-vendor", "message": "Tool registered successfully" } }
```

---

### Get tool

```
GET /admin/nerve/tools/:id
```

---

### Update tool

```
PUT /admin/nerve/tools/:id
```

Send any subset of `{ description, callbackUrl, inputFields, outputFields }`.

---

### Delete tool

```
DELETE /admin/nerve/tools/:id
```

> Agents that referenced this tool lose access immediately.

---

## Callback Route Pattern

Create a route in cortex-base that nerve will POST to when an agent calls a tool:

```ts
// src/api/admin/nerve-callbacks/lookup-vendor/route.ts
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { vendor_id } = req.body as { vendor_id: string }

  // resolve any Medusa module
  const pomService = req.scope.resolve("pom")
  const vendor = await pomService.retrieveVendor(vendor_id)

  // return plain JSON — this is what the agent sees as the tool result
  res.json({
    name: vendor.name,
    status: vendor.status,
    payment_terms: vendor.payment_terms_default,
  })
}
```

Register the tool pointing to this route:
```json
{
  "callbackUrl": "https://your-app.com/admin/nerve-callbacks/lookup-vendor"
}
```

---

## Typical Setup Sequence

```
1. Create tools  →  POST /admin/nerve/tools
2. Create agents →  POST /admin/nerve/agents  (reference tool IDs from step 1)
3. Invoke agent  →  POST /admin/nerve/agents/:id/generate
```

---

## Error Responses

All errors follow the standard cortex-base shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Agent id is required",
    "status": 400
  }
}
```

| Status | Code                  | When                                    |
|--------|-----------------------|-----------------------------------------|
| 400    | `VALIDATION_ERROR`    | Missing or invalid request body fields  |
| 404    | `RESOURCE_NOT_FOUND`  | Agent or tool ID does not exist         |
| 500    | `INTERNAL_ERROR`      | nerve-headless returned an error        |
| 503    | `SERVICE_UNAVAILABLE` | nerve-headless is unreachable           |
