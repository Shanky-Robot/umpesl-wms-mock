# Adding New Modules to Permissions

> Step-by-step guide for integrating a new module into the permission matrix, middleware, and admin UI.

> **⚠ Start here first:** The [Module Creation Guide](../modules/MODULE-CREATION-GUIDE.md) covers the **complete** new-module workflow — Medusa models, migrations, and Cerbos policy declarations. This document covers only the permission matrix UI, middleware registration, and audit trail, which you do **after** the module code and Cerbos policies already exist.

> **Cerbos policies are no longer YAML files.** Step 2 in this document is superseded. All resource policies, field definitions, and field policies are now declared in `src/modules/<name>/policy/index.ts` and pushed to Cerbos via `pnpm cerbos:seed`. See [Module Creation Guide — Step 9](../modules/MODULE-CREATION-GUIDE.md#step-9--create-the-policy-declaration).

---

## Overview

When you add a new module (e.g., `inventory`, `invoice`, `budget`) to the system, you need to update **5 locations** so it is fully integrated into the permission matrix, Cerbos authorization, and the admin UI.

```
Checklist:
  1. Define the module in module-actions config        (admin UI)
  2. [SUPERSEDED] Create policy/index.ts instead       (see Module Creation Guide Step 9)
  3. Register the route in middleware                  (enforcement)
  4. Add the resource filter to the audit page         (audit trail)
  5. Update Cerbos derived roles if needed             (optional — in policy/index.ts)
```

---

## Step 1: Define the Module in `module-actions.ts`

**File:** `src/admin/config/module-actions.ts`

This file drives the **Permission Matrix** UI that appears when creating/editing roles. Add your module to the `MODULE_DEFINITIONS` array.

### Example: Adding an `inventory` module

```typescript
// In MODULE_DEFINITIONS array:
{
  id: "inventory",              // Must match the Cerbos resource name
  label: "Inventory",           // Display name in the UI
  category: "Warehouse",        // Category heading in the permission matrix
  actions: [
    {
      id: "read",
      label: "View",
      description: "View inventory items",
      availableConditions: ["same_department"],
    },
    {
      id: "create",
      label: "Create",
      description: "Create new inventory items",
      availableConditions: [],
    },
    {
      id: "update",
      label: "Edit",
      description: "Edit inventory items",
      availableConditions: ["only_own", "same_department", "allowed_statuses"],
      defaultConditions: { allowed_statuses: ["draft", "active"] },
    },
    {
      id: "delete",
      label: "Delete",
      description: "Delete inventory items",
      availableConditions: ["only_own", "allowed_statuses"],
      defaultConditions: { allowed_statuses: ["draft"] },
    },
    {
      id: "adjust",
      label: "Adjust Stock",
      description: "Adjust inventory quantities",
      availableConditions: [
        "same_department",
        "require_notes",
        "business_hours_only",
      ],
      defaultConditions: { require_notes: true },
    },
    {
      id: "export",
      label: "Export",
      description: "Export inventory data",
      availableConditions: [],
    },
  ],
},
```

### Key fields explained

| Field | Purpose |
|---|---|
| `id` | Internal identifier. **Must match** the Cerbos resource name and the `resource` value stored in `mo_role_permission`. |
| `label` | Human-readable name shown in the permission matrix UI. |
| `category` | Groups modules together in the UI. Use an existing category or create a new one. |
| `actions[].id` | Action identifier. **Must match** what the middleware resolves (e.g., `read`, `create`, `approve`). |
| `actions[].availableConditions` | Which condition fields appear in the UI when this action is enabled. Pick from the keys in `CONDITION_FIELDS`. |
| `actions[].defaultConditions` | Auto-applied conditions when the action is first enabled. Helps enforce safe defaults (e.g., delete only drafts). |

### Available condition keys

The full list of condition keys is defined in `CONDITION_FIELDS` in the same file. Common ones:

| Key | Type | Use case |
|---|---|---|
| `max_amount` | number | Cap monetary actions |
| `min_amount` | number | Minimum threshold |
| `only_own` | boolean | Restrict to items the user created |
| `exclude_own` | boolean | Prevent self-approval |
| `same_department` | boolean | Restrict to user's department |
| `allowed_departments` | string[] | Whitelist specific departments |
| `allowed_statuses` | string[] | Restrict to items in certain statuses |
| `max_risk_level` | select | Low/Medium/High risk cap |
| `require_notes` | boolean | Must provide notes/comments |
| `require_attachment` | boolean | Must attach a file |
| `business_hours_only` | boolean | 9am-6pm only |
| `no_weekends` | boolean | Block weekend actions |
| `custom_expression` | string | Arbitrary CEL expression |

### Adding new condition fields

If your module needs a condition that doesn't exist yet, add it in **3 places**:

1. **`src/types/permissions.ts`** — Add the field to the `ActionConditions` interface:
   ```typescript
   export interface ActionConditions {
     // ... existing fields
     max_shelf_life_days?: number   // New condition
   }
   ```

2. **`src/admin/config/module-actions.ts`** — Add to `CONDITION_FIELDS` array:
   ```typescript
   {
     key: "max_shelf_life_days",
     label: "Max Shelf Life",
     description: "Maximum shelf life in days",
     type: "number",
     group: "custom",   // Or create a new group
   },
   ```

3. **`src/types/permissions.ts`** — If adding a new group, add it to `ConditionGroup`:
   ```typescript
   export type ConditionGroup =
     | "amount"
     // ... existing groups
     | "inventory"   // New group
   ```

4. **Enforce it** — See Step 2 (Cerbos policy) and the middleware's `checkAppLayerConditions()` if it's a runtime check.

---

## Step 2: Create a Cerbos Resource Policy

> **⚠ This step is superseded.** Cerbos policies are no longer stored as YAML files. Instead, declare your policy in `src/modules/<name>/policy/index.ts` and run `pnpm cerbos:seed`. The YAML template below is kept for reference only.
>
> → See [Module Creation Guide — Step 9](../modules/MODULE-CREATION-GUIDE.md#step-9--create-the-policy-declaration) for the current workflow.

**[Legacy reference only] File:** `cerbos/policies/resource_policies/<resource>.yaml`

Every protected resource needs a Cerbos policy. Copy an existing one and adapt it.

### Minimal template

```yaml
apiVersion: api.cerbos.dev/v1
resourcePolicy:
  resource: "inventory"           # Must match module ID from Step 1
  version: "default"
  derivedRolesImports:
    - pom_derived_roles           # Import shared derived roles

  rules:
    # Super admin: full access
    - actions: ["*"]
      effect: EFFECT_ALLOW
      roles: ["super_admin"]
      name: "super_admin_full_access"

    # Dynamic read permission
    - actions: ["read"]
      effect: EFFECT_ALLOW
      roles: ["user"]
      condition:
        match:
          expr: >
            has(P.attr.custom_permissions) &&
            has(P.attr.custom_permissions.inventory) &&
            P.attr.custom_permissions.inventory.read == true
      name: "dynamic_read"

    # Dynamic create permission
    - actions: ["create"]
      effect: EFFECT_ALLOW
      roles: ["user"]
      condition:
        match:
          expr: >
            has(P.attr.custom_permissions) &&
            has(P.attr.custom_permissions.inventory) &&
            P.attr.custom_permissions.inventory.create == true
      name: "dynamic_create"

    # Dynamic update permission
    - actions: ["update"]
      effect: EFFECT_ALLOW
      roles: ["user"]
      condition:
        match:
          all:
            of:
              - expr: >
                  has(P.attr.custom_permissions) &&
                  has(P.attr.custom_permissions.inventory) &&
                  P.attr.custom_permissions.inventory.update == true
              # Add status/ownership checks as needed:
              # - expr: R.attr.status == "draft"
              # - expr: R.attr.created_by == P.id
      name: "dynamic_update"

    # Dynamic delete permission
    - actions: ["delete"]
      effect: EFFECT_ALLOW
      roles: ["user"]
      condition:
        match:
          all:
            of:
              - expr: >
                  has(P.attr.custom_permissions) &&
                  has(P.attr.custom_permissions.inventory) &&
                  P.attr.custom_permissions.inventory.delete == true
              - expr: R.attr.status == "draft"
      name: "dynamic_delete"
```

### Adding amount-based checks

If your module has monetary actions (approve, submit), add an amount check:

```yaml
    - actions: ["approve"]
      effect: EFFECT_ALLOW
      roles: ["user"]
      condition:
        match:
          all:
            of:
              - expr: >
                  has(P.attr.custom_permissions) &&
                  has(P.attr.custom_permissions.inventory) &&
                  P.attr.custom_permissions.inventory.approve == true
              # Self-approval prevention
              - expr: R.attr.created_by != P.id
              # Per-module amount limit
              - expr: >
                  !has(P.attr.custom_conditions) ||
                  !has(P.attr.custom_conditions.action_limits) ||
                  !has(P.attr.custom_conditions.action_limits.approve) ||
                  !has(P.attr.custom_conditions.action_limits.approve.max_amount) ||
                  R.attr.amount <= P.attr.custom_conditions.action_limits.approve.max_amount
              # Fallback to role-level approval limit
              - expr: >
                  !has(P.attr.approval_limit) ||
                  P.attr.approval_limit == 0 ||
                  R.attr.amount <= P.attr.approval_limit
      name: "dynamic_approve"
```

### Validate the policy

```powershell
pnpm check:policies
```

This compiles all policies and runs any test files in `cerbos/tests/`.

---

## Step 3: Register Routes in Middleware

**File:** `src/api/middlewares.ts`

Two changes required:

### 3a. Add the route-to-resource mapping

```typescript
const ROUTE_RESOURCE_MAP: Record<string, string> = {
  "/admin/purchase-orders": "purchase_order",
  "/admin/vendors": "vendor",
  "/admin/contracts": "contract",
  "/admin/roles": "role",
  "/admin/inventory": "inventory",       // <-- ADD THIS
}
```

### 3b. Register the authorization middleware

```typescript
export default defineMiddlewares({
  routes: [
    // ... existing routes
    {
      matcher: "/admin/inventory*",
      middlewares: [authorizationMiddleware],
    },
  ],
})
```

### Custom action resolution

The middleware auto-maps HTTP methods to actions (`GET` -> `read`, `POST` -> `create`, etc.). For custom actions like `approve` or `adjust`, the middleware reads URL suffixes:

- `POST /admin/inventory/:id/adjust` resolves to action `adjust`
- `POST /admin/inventory/:id/approve` resolves to action `approve`

If your module has custom actions beyond the standard CRUD, make sure your route URLs end with the action name (e.g., `/admin/inventory/:id/adjust`).

---

## Step 4: Add to the Audit Trail Filter

**File:** `src/admin/routes/audit/page.tsx`

Add your resource to the Resource Type filter dropdown so audit logs can be filtered:

```tsx
<Select.Content>
  <Select.Item value="__all__">All</Select.Item>
  <Select.Item value="purchase_order">Purchase Orders</Select.Item>
  <Select.Item value="vendor">Vendors</Select.Item>
  <Select.Item value="contract">Contracts</Select.Item>
  <Select.Item value="role">Roles</Select.Item>
  <Select.Item value="inventory">Inventory</Select.Item>   {/* ADD */}
</Select.Content>
```

---

## Step 5 (Optional): Update Derived Roles

**File:** `cerbos/policies/derived_roles/pom_roles.yaml`

If your resource needs ownership or department-based derived roles, add them here:

```yaml
- name: inventory_owner
  parentRoles: ["user"]
  condition:
    match:
      expr: R.attr.created_by == P.id

- name: inventory_department_member
  parentRoles: ["user"]
  condition:
    match:
      expr: >
        has(P.attr.department) &&
        has(R.attr.department) &&
        P.attr.department == R.attr.department
```

Then reference them in your resource policy's `derivedRolesImports`.

---

## Step 6 (Optional): Add App-Layer Condition Enforcement

**File:** `src/api/middlewares.ts` — `checkAppLayerConditions()` function

Some conditions are enforced at the application layer (not in Cerbos), because they depend on request body data or real-time checks:

| Condition | What it checks |
|---|---|
| `require_notes` | `body.notes`, `body.reason`, or `body.comment` is present |
| `require_attachment` | `body.attachments` or `body.files` is present |
| `business_hours_only` | Current time is 9am-6pm |
| `no_weekends` | Current day is not Saturday/Sunday |

If your module uses these conditions, they are already handled. If you need a new app-layer condition, add a check in `checkAppLayerConditions()`.

---

## Complete Checklist

- [ ] Added module to `MODULE_DEFINITIONS` in `src/admin/config/module-actions.ts`
- [ ] Created Cerbos policy at `cerbos/policies/resource_policies/<resource>.yaml`
- [ ] Added route mapping to `ROUTE_RESOURCE_MAP` in `src/api/middlewares.ts`
- [ ] Registered middleware matcher in `defineMiddlewares` in `src/api/middlewares.ts`
- [ ] Added resource to audit trail filter in `src/admin/routes/audit/page.tsx`
- [ ] (Optional) Added derived roles in `cerbos/policies/derived_roles/pom_roles.yaml`
- [ ] (Optional) Added new condition fields to `ActionConditions` type and `CONDITION_FIELDS`
- [ ] Ran `pnpm check:policies` to confirm every registered resource declares a policy
- [ ] Created a role with the new module's permissions and tested end-to-end

---

## Multi-Role Condition Merging

When a user has multiple roles with conditions on the same action, the UAM service merges them using these strategies (defined in `src/modules/uam/service.ts` → `mergeConditionValue()`):

| Condition | Merge Strategy | Example |
|---|---|---|
| `max_amount`, `max_contract_value`, `max_contract_duration` | **Highest wins** | Role A: 100k, Role B: 500k → 500k |
| `min_amount` | **Lowest wins** | Role A: 10k, Role B: 50k → 10k |
| `exclude_own`, `require_notes`, `require_attachment`, `business_hours_only`, `no_weekends` | **Restrictive** (true if any) | Role A: true, Role B: false → true |
| `only_own`, `same_department` | **Permissive** (false wins) | Role A: true, Role B: false → false |
| `allowed_departments`, `allowed_statuses`, `allowed_vendor_categories` | **Union** | Role A: ["procurement"], Role B: ["finance"] → ["procurement", "finance"] |

---

## Troubleshooting

### Module doesn't appear in Permission Matrix

- Check that the `id` in `MODULE_DEFINITIONS` is unique
- Make sure `category` is a non-empty string
- Restart the dev server after editing `module-actions.ts`

### 403 on all requests to the new module

- Verify the Cerbos policy file name and `resource:` value match the module `id`
- Run `pnpm check:policies` to catch a resource registered without a policy
- Ensure the `ROUTE_RESOURCE_MAP` entry matches your API route prefix exactly
- Verify a role has been created with permissions for the new module

### Conditions not being enforced

- For Cerbos-level conditions (amount, ownership, department): check the policy CEL expressions
- For app-layer conditions (notes, attachments, time): check `checkAppLayerConditions()` in middleware
- View the audit trail at `/admin/audit` to see what data was sent to Cerbos
