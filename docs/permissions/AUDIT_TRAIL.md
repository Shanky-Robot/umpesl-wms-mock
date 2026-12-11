# Audit Trail

> Complete logging of all permission checks for compliance and debugging

---

## Overview

The Cortex maintains a **two-layer audit trail**:

1. **Application-level** (Database) — Primary audit system, accessible via API and admin UI
2. **Cerbos-level** (File-based) — Low-level decision logs for debugging

---

## Application-Level Audit (Primary)

### Data Model

Every permission check is logged to the `mo_permission_audit_log` table:

| Field | Type | Description |
|---|---|---|
| `id` | string | Primary key |
| `actor_id` | string | User performing the action |
| `actor_roles` | JSON | User's roles at time of action |
| `actor_department` | string | User's department |
| `action` | string | Action attempted (read, approve, etc.) |
| `resource_type` | string | Resource kind (purchase_order, vendor, etc.) |
| `resource_id` | string | Specific resource ID |
| `resource_attributes` | JSON | Resource context (amount, status, etc.) |
| `principal_attributes` | JSON | User context (department, limits, etc.) |
| `conditions_evaluated` | JSON | Conditions checked (action_limits, etc.) |
| `decision` | string | ALLOW or DENY |
| `denial_reason` | string | Human-readable reason (if denied) |
| `ip_address` | string | Request IP address |
| `user_agent` | string | Browser user agent |
| `created_at` | timestamp | When the check occurred |

### How It Works

The authorization middleware logs every permission check asynchronously (non-blocking):

```
Request -> Middleware -> Cerbos check -> Log to DB (async) -> Response
```

Even if the audit log fails to write, the request is not affected.

---

## API Endpoints

### List Audit Trail

```
GET /admin/audit?actor_id=&resource_type=&action=&decision=&from=&to=&limit=50&offset=0
```

**Query Parameters:**
- `actor_id` — Filter by user
- `resource_type` — Filter by resource (purchase_order, vendor, contract)
- `action` — Filter by action (read, approve, etc.)
- `decision` — Filter by ALLOW or DENY
- `from` / `to` — Date range (ISO 8601)
- `limit` / `offset` — Pagination

### Audit Summary

```
GET /admin/audit/summary
```

Returns:
```json
{
  "total": 1250,
  "allowed": 1180,
  "denied": 70,
  "by_resource": { "purchase_order": 800, "vendor": 300, "contract": 150 },
  "by_action": { "read": 600, "approve": 200, "create": 150, ... }
}
```

### User Audit Trail

```
GET /admin/audit/users/:userId
```

Returns all permission checks for a specific user, with summary stats.

### Entity Audit Trail

```
GET /admin/audit/entities/:resourceType/:resourceId
```

Returns all permission checks for a specific resource (e.g., a specific PO).

### Export

```
GET /admin/audit/export?format=csv&from=&to=
```

Exports audit trail as CSV or JSON. Supports date range filtering.

---

## Admin UI

The audit trail is accessible at `/admin/audit` in the admin dashboard.

Features:
- Summary cards (total, allowed, denied)
- Filterable table (by decision, resource type, date range)
- Pagination
- CSV/JSON export buttons
- Click-through to user or entity detail

---

## Cerbos-Level Audit (Secondary)

### Configuration

Cerbos audit is configured in `cerbos/config/cerbos.yaml`:

```yaml
audit:
  enabled: true
  accessLogsEnabled: true
  decisionLogsEnabled: true
  backend: local
  local:
    storagePath: ./audit
    retentionPeriod: 720h  # 30 days
```

### Important Notes

- Cerbos uses **Badger DB** for local storage, so audit files are **binary** (`.vlog` format), not human-readable JSON
- These logs are primarily for Cerbos-internal debugging
- For human-readable audit data, use the **application-level audit** via API/UI
- The audit directory is git-ignored (only `.gitkeep` is tracked)
- Retention is 30 days; old entries are automatically purged

### Accessing Cerbos Logs

For debugging, you can query Cerbos audit via its Admin API:

```bash
# List recent decision logs (requires Cerbos admin API enabled)
curl http://localhost:3592/api/audit/decision_logs?tail=10
```

---

## Verification Checklist

### Configuration
- [x] `audit.enabled: true` in cerbos.yaml
- [x] `audit.decisionLogsEnabled: true` in cerbos.yaml
- [x] `audit.local.storagePath` points to `./audit`
- [x] Audit directory exists with `.gitkeep`
- [x] 30-day retention configured

### Application-Level Audit
- [x] `mo_permission_audit_log` table exists
- [x] UAM service has `logPermissionCheck()` method
- [x] Middleware logs every permission check (async)
- [x] Entries contain: actor, resource, action, decision, reason

### API Endpoints
- [x] `GET /admin/audit` — List with filters and pagination
- [x] `GET /admin/audit/summary` — Dashboard stats
- [x] `GET /admin/audit/users/:id` — User trail
- [x] `GET /admin/audit/entities/:kind/:id` — Entity trail
- [x] `GET /admin/audit/export` — CSV/JSON export

### UI
- [x] Audit page renders at `/admin/audit`
- [x] Filters work (decision, resource type, date range)
- [x] Pagination works
- [x] Export buttons work
