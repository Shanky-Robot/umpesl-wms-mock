# Roles

> Creating and managing roles with per-module permissions

---

## Overview

Roles define what a user can do in the system. Each role has:

- **Basic info**: Name, description, seniority level
- **Global flags**: Cross-department approval, high-risk approval
- **Module permissions**: Per-module, per-action permissions with optional limits

---

## Role Model

| Field | Type | Description |
|---|---|---|
| `name` | string | Unique role name |
| `description` | string | Optional description |
| `seniority_level` | enum | junior, mid, senior, lead, manager, director |
| `approval_limit` | number | Fallback approval limit (used when no per-module limit) |
| `can_approve_cross_department` | boolean | Can approve items from other departments |
| `can_approve_high_risk` | boolean | Can approve high-risk vendors |
| `is_system_role` | boolean | System roles cannot be deleted |
| `is_active` | boolean | Inactive roles grant no permissions |

---

## Creating a Role

### Via Admin UI

1. Navigate to **Roles** in the sidebar
2. Click **Create Role**
3. Fill in:
   - **Role Name** (required)
   - **Description**
   - **Seniority Level** — Affects which actions are available (e.g., delete requires manager+)
4. Set **Role Attributes**:
   - **Cross-Department Approval** — Toggle on to allow approving items from other departments
   - **High-Risk Approval** — Toggle on to allow approving high-risk vendors
5. Set **Approval Limit** — This is the fallback limit used when a module doesn't have its own limit
6. Configure **Module Permissions**:
   - Use presets (No Access, View Only, Contributor, Manager, Full Access)
   - Or expand each module for fine-grained control
   - Set per-module conditions for approve and submit actions
7. Click **Create Role**

### Via API

```bash
POST /admin/roles
Content-Type: application/json

{
  "name": "Materials Manager",
  "description": "Manages procurement materials",
  "seniority_level": "manager",
  "approval_limit": 500000,
  "can_approve_cross_department": false,
  "can_approve_high_risk": false,
  "permissions": [
    { "resource": "purchase_order", "action": "read" },
    { "resource": "purchase_order", "action": "create" },
    { "resource": "purchase_order", "action": "update" },
    { "resource": "purchase_order", "action": "submit", "conditions": { "max_amount": 500000 } },
    { "resource": "purchase_order", "action": "approve", "conditions": { "max_amount": 100000, "same_department_only": true, "exclude_own": true } },
    { "resource": "vendor", "action": "read" },
    { "resource": "vendor", "action": "create" }
  ]
}
```

---

## Permission Presets

When setting a role's permissions in the matrix, each **module** can be set with a
preset — a quick template that toggles a group of actions. After applying a preset
you can still fine-tune individual actions on/off. Presets are defined in
`src/admin/components/permission-matrix.tsx`.

| Preset | Actions granted | Use it when the role should… |
|---|---|---|
| **No Access** | *(none)* | not touch the module at all (it is hidden from the user's UI) |
| **View Only** | `read` | be able to view/list records but change nothing |
| **Contributor** | `read`, `create`, `update` | add and edit records, but **not delete** and **not approve/reject** |
| **Manager** | `read`, `create`, `update`, `delete`, `approve`, `reject` | run the full operational lifecycle, including delete and the approval workflow |
| **Full Access** | **every action the module defines** (computed per module) | do everything for that module, including its module-specific actions |

**Contributor → Manager → Full Access** is a power ladder:

- **Contributor** = content work only (view / create / edit).
- **Manager** = Contributor **+ delete + approve + reject**.
- **Full Access** = the superset — **all** of the module's actions, including the
  module-specific extras that Manager does not include. Those extras vary by module,
  e.g. Purchase Orders add `submit` / `cancel` / `export`; Vendors add `activate` /
  `deactivate` / `blacklist`; Contracts add `terminate` / `export`; Documents add
  `download` / `share`.

> "Full Access" is **computed per module** — it enables every action that module
> exposes, so it differs from "Manager" exactly by the module-specific actions.

Each toggled action maps to a `custom_permissions.<resource>.<action>` flag on the
principal, which the Cerbos policies enforce (via the permission-matrix `dynamic_*`
rules). See [Authorization Architecture](AUTHORIZATION-ARCHITECTURE.md).

---

## Seniority Levels

Seniority affects certain policy rules:

| Level | Delete POs | Terminate Contracts | Blacklist Vendors |
|---|---|---|---|
| junior | No | No | No |
| mid | No | No | No |
| senior | No | Yes | No |
| lead | No | Yes | No |
| manager | Yes | Yes | No |
| director | Yes | Yes | Yes |

---

## Multi-Role Users

Users can have multiple roles. When permissions overlap:

- **Actions**: Allowed if **any** role grants the action
- **Amount limits**: The **highest** limit across roles is used
- **Boolean conditions**: Most permissive wins (`same_department_only: false` overrides `true`)
- **`exclude_own`**: If **any** role requires it, it's enforced (most restrictive)

---

## Assigning Roles to Users

### Via Invite

When inviting a user, select their roles:

```bash
POST /admin/invite-roles
{
  "email": "user@company.com",
  "role_ids": ["role_materials_mgr"]
}
```

### Via User Management

```bash
POST /admin/users/:userId/roles
{
  "role_ids": ["role_materials_mgr", "role_viewer"]
}
```

---

## Delegation

<a id="delegation"></a>

When a user is away, they can delegate their approval authority to another user.

### Creating a Delegation

```bash
POST /admin/delegations
{
  "delegator_id": "user_manager_001",
  "delegate_id": "user_senior_001",
  "resource_type": "purchase_order",
  "max_amount": 200000,
  "start_date": "2026-02-20T00:00:00Z",
  "end_date": "2026-02-27T00:00:00Z"
}
```

### How Delegation Works

- The delegate temporarily gains the delegator's approval authority
- Limited by the delegation's `max_amount` (may be lower than delegator's limit)
- Limited by date range (`start_date` to `end_date`)
- Can be scoped to a specific `resource_type` or apply to all
- Can be revoked early by the delegator
- All delegated actions are logged in the audit trail

### Revoking a Delegation

```bash
POST /admin/delegations/:id/revoke
```

---

## Default System Roles

The system comes with one built-in role:

| Role | Description |
|---|---|
| `super_admin` | Full access to everything. Cannot be deleted. |

All other roles are custom and created by administrators.

### Bootstrapping the First Super Admin

The `super_admin` role is created automatically by the seed script (`src/scripts/seed-super-admin.ts`), which runs on every container start via `docker/entrypoint.sh`. It:

1. Creates the `super_admin` role (or updates its permissions if it already exists)
2. Assigns **all** permissions across every resource (purchase_order, vendor, contract, role)
3. For each email in `SUPER_ADMIN_EMAILS`: creates the Medusa user + auth identity if they don't exist, then assigns the role

**Environment variables:**

| Variable | Default | Description |
|---|---|---|
| `SUPER_ADMIN_EMAILS` | `mark@cidroy.com` | Comma-separated list of emails |
| `SUPER_ADMIN_PASSWORD` | `ChangeMe123!` | Password for auto-created users (change on first login) |
| `SEED_SUPER_ADMIN` | `true` | Set to `false` to skip seeding |

You can also run it manually:

```bash
pnpm seed:super-admin
```

> **Production:** Always change the default password via the `SUPER_ADMIN_PASSWORD` env var. The seed script is idempotent — it won't overwrite existing users or duplicate role assignments.
