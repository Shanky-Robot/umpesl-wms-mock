# Per-Module Action Limits

> Set different approval/submit/create limits for each module independently

---

## Overview

Action limits allow you to control **how much** a role can do, not just **what** they can do. Limits are set **per module and per action**, so a user can have:

- Approve up to Rs 1,00,000 for **Purchase Orders**
- Approve up to Rs 50,00,000 for **Contracts**
- Approve any amount for **Vendors** (no monetary limit, but risk-level restricted)

This is more granular than a single "approval limit" on the role.

---

## How Limits Are Stored

Each permission in `mo_role_permission` has a `conditions` JSON field:

```
mo_role_permission:
  id: "perm_001"
  role_id: "role_materials_mgr"
  resource: "purchase_order"
  action: "approve"
  conditions: {
    "max_amount": 100000,
    "same_department_only": true,
    "exclude_own": true
  }
```

When a user has multiple roles, the **most permissive** limit wins (highest `max_amount`).

---

## How Limits Are Evaluated

### Flow

1. **Middleware** calls `uamService.getUserActionLimits(userId, resource)`
2. This returns aggregated limits across all roles:
   ```json
   {
     "approve": { "max_amount": 100000, "same_department_only": true, "exclude_own": true },
     "submit": { "max_amount": 500000 }
   }
   ```
3. Limits are passed to Cerbos as `P.attr.custom_conditions.action_limits`
4. **Cerbos policy** checks: `R.attr.amount <= P.attr.custom_conditions.action_limits.approve.max_amount`
5. If no per-module limit is set, falls back to the role-level `approval_limit`

### Fallback Behavior

```
Per-module action_limits.approve.max_amount set?
  YES -> Use that limit
  NO  -> Use role-level approval_limit
          approval_limit == 0? -> No amount restriction
```

---

## Supported Actions with Limits

### Purchase Orders

| Action | Supports Amount Limit | Supports Conditions |
|---|---|---|
| read | No | - |
| create | No | - |
| update | No | Status: draft only |
| submit | Yes (`max_amount`) | `only_own` (creator only) |
| approve | Yes (`max_amount`) | `exclude_own`, `same_department_only` |
| reject | No | `exclude_own`, `same_department_only` |
| delete | No | Status: draft only |
| cancel | No | Status check |
| export | No | - |

### Contracts

| Action | Supports Amount Limit | Supports Conditions |
|---|---|---|
| approve | Yes (`max_amount` on `value`) | `exclude_own` |
| create | No | - |

### Vendors

| Action | Supports Amount Limit | Supports Conditions |
|---|---|---|
| approve | Yes (`max_amount` on `credit_limit`) | Risk level check |

---

## Conditions

<a id="conditions"></a>

### `max_amount`
Maximum monetary value the user can act on.
- For PO approve: checked against `total_amount`
- For PO submit: checked against `total_amount`
- For contract approve: checked against `total_value`
- For vendor approve: checked against `credit_limit`

### `same_department_only`
When `true`, the user can only perform the action on resources from their own department.
When `false` (or when the role has `can_approve_cross_department: true`), cross-department actions are allowed.

### `exclude_own`
When `true`, the user cannot perform the action on resources they created. This prevents self-approval.

---

## Setting Limits in the UI

When creating or editing a role:

1. Go to **Roles** > **Create Role** (or edit existing)
2. In the **Permissions** section, expand a module (e.g., Purchase Orders)
3. Enable the **Approve** action
4. The **Approval Conditions** panel appears:
   - Set **Max Approval Amount** for this specific module
   - Toggle **Same department only**
   - Toggle **Cannot approve own requests**
5. Enable the **Submit** action to see submit-specific limits

The role-level **Approval Limit** (in Role Attributes) acts as a fallback for modules that don't have a specific limit set.

---

## API

### Create Role with Per-Module Limits

```bash
POST /admin/roles
Content-Type: application/json

{
  "name": "Procurement Manager",
  "seniority_level": "manager",
  "approval_limit": 500000,
  "permissions": [
    {
      "resource": "purchase_order",
      "action": "approve",
      "conditions": {
        "max_amount": 100000,
        "same_department_only": true,
        "exclude_own": true
      }
    },
    {
      "resource": "purchase_order",
      "action": "submit",
      "conditions": {
        "max_amount": 500000
      }
    },
    {
      "resource": "contract",
      "action": "approve",
      "conditions": {
        "max_amount": 5000000
      }
    }
  ]
}
```

### Check User's Effective Limits

The middleware automatically resolves limits. When a request is denied, the response includes the reason:

```json
{
  "message": "Permission denied",
  "resource": "purchase_order",
  "action": "approve",
  "reason": "The amount (Rs 7,50,000) exceeds your approve limit of Rs 1,00,000 for Purchase Orders."
}
```

---

## Examples

### Example 1: Junior Procurement Officer

```
Purchase Orders:
  - read: allowed
  - create: allowed
  - submit: max Rs 50,000
  - approve: NOT allowed
  - delete: NOT allowed

Vendors:
  - read: allowed
  - create: allowed

Contracts:
  - read: allowed
```

### Example 2: Senior Procurement Manager

```
Purchase Orders:
  - read: allowed
  - create: allowed
  - submit: max Rs 10,00,000
  - approve: max Rs 5,00,000 (not own, same dept)
  - delete: draft only

Vendors:
  - read: allowed
  - create: allowed
  - approve: low/medium risk only

Contracts:
  - read: allowed
  - create: allowed
  - approve: max Rs 50,00,000 (not own)
```

### Example 3: Finance Director

```
Purchase Orders:
  - approve: max Rs 50,00,000 (cross-department)

Vendors:
  - approve: all risk levels

Contracts:
  - approve: max Rs 1,00,00,000
```
