[← Back to Index](./INDEX.md)

# Implementation Plan: Audit Verification, Docs Reorg & Per-Module Action Limits

> **Historical planning document.** Kept as the record of what was proposed and
> why. Paths here describe the codebase as it was at the time — notably
> `src/modules/uam/*`, which has since migrated into the `@cortex/uam` package
> in cortex-core. Do not use this as a current map; see
> [AUTHORIZATION-ARCHITECTURE.md](./permissions/AUTHORIZATION-ARCHITECTURE.md).

## Analysis Summary

### Part 1: Cerbos Audit Trail — Current State
**Already fully implemented.** The system has:
- Cerbos config with audit enabled (`cerbos/config/cerbos.yaml`)
- Application-level audit logging to `mo_permission_audit_log` table (via middleware)
- API routes: `/admin/audit`, `/admin/audit/summary`, `/admin/audit/users/:id`, `/admin/audit/entities/:kind/:id`, `/admin/audit/export`
- Admin UI page at `/admin/routes/audit/page.tsx`
- Note: Cerbos-native audit files in `cerbos/audit/` are **binary** (Badger DB `.vlog` format), NOT JSON text files as the prompt suggests. The actual working audit trail is the **application-level database logging**.

**No code changes needed** — just verification that Docker/Cerbos is running and audit entries exist.

### Part 2: Documentation Reorganization — Current State
Current docs are flat in `docs/` with:
- `README.md`, `CERBOS.md`, `POM-MODULE.md`, `MODIFICATION-GUIDE.md`
- `modules/pom/` subdirectory (8 files)

**Needs**: Master `INDEX.md`, reorganized folder structure.

### Part 3: Per-Module Action Limits — **KEY GAP FOUND**
The UI already lets you set per-module approval limits. The middleware already loads and sends `action_limits` to Cerbos. **But the Cerbos policies don't use them for approve!**

- `purchase_order.yaml` approve rule uses `P.attr.approval_limit` (role-level) instead of `P.attr.custom_conditions.action_limits.approve.max_amount` (per-module)
- `contract.yaml` approve rule uses `P.attr.approval_limit` (role-level) too
- `vendor.yaml` approve rule doesn't check amount at all (only risk-based)
- Submit already works correctly with per-action limits via `P.attr.custom_conditions.action_limits.submit.max_amount`

---

## Implementation Steps

### Step 1: Update Cerbos Purchase Order Policy (approve rule)
**File**: `cortex-base/cerbos/policies/resource_policies/purchase_order.yaml`

Change the approve rule's amount check from:
```yaml
# Old: uses role-level approval_limit
- expr: >
    !has(P.attr.approval_limit) ||
    P.attr.approval_limit == 0 ||
    R.attr.amount <= P.attr.approval_limit
```
To:
```yaml
# New: prefer per-module limit, fall back to role-level limit
- expr: >
    (has(P.attr.custom_conditions) &&
     has(P.attr.custom_conditions.action_limits) &&
     has(P.attr.custom_conditions.action_limits.approve) &&
     has(P.attr.custom_conditions.action_limits.approve.max_amount) &&
     R.attr.amount <= P.attr.custom_conditions.action_limits.approve.max_amount) ||
    (!has(P.attr.custom_conditions) ||
     !has(P.attr.custom_conditions.action_limits) ||
     !has(P.attr.custom_conditions.action_limits.approve) ||
     !has(P.attr.custom_conditions.action_limits.approve.max_amount)) &&
    (!has(P.attr.approval_limit) ||
     P.attr.approval_limit == 0 ||
     R.attr.amount <= P.attr.approval_limit)
```

Also update same_department and exclude_own to use per-module conditions when available.

### Step 2: Update Cerbos Contract Policy (approve rule)
**File**: `cortex-base/cerbos/policies/resource_policies/contract.yaml`

Same pattern — use `P.attr.custom_conditions.action_limits.approve.max_amount` with fallback to `P.attr.approval_limit`.

### Step 3: Update Cerbos Vendor Policy (approve rule)
**File**: `cortex-base/cerbos/policies/resource_policies/vendor.yaml`

Add optional per-module max risk level from action_limits conditions.

### Step 4: Update Denial Reason Logic in Middleware
**File**: `cortex-base/src/api/middlewares.ts`

Update `getDenialReason()` to use per-module action limits when available, providing more specific error messages like "Your approve limit for Purchase Orders is ₹1,00,000".

### Step 5: Create Documentation Structure
Create the following files:
- `docs/INDEX.md` — Master documentation index
- `docs/permissions/INDEX.md` — Permissions overview
- `docs/permissions/ACTION_LIMITS.md` — Per-module action limits documentation
- `docs/permissions/AUDIT_TRAIL.md` — Audit trail documentation
- `docs/permissions/ROLES.md` — Roles documentation

Move/reference existing docs appropriately.

### Step 6: Verify Cerbos Audit Trail
Run verification steps:
- Check `cerbos.yaml` config is correct (already confirmed)
- Confirm audit API routes respond
- Document that Cerbos native logs are binary (not JSON text) and the app-level DB audit is the primary system

### Step 7: Run Cerbos Policy Tests
**File**: `cortex-base/cerbos/tests/purchase_order_test.yaml`

Update tests to verify per-module action limits work correctly for approve actions.

---

## Files Modified
1. `cerbos/policies/resource_policies/purchase_order.yaml` — Use per-module approve limits
2. `cerbos/policies/resource_policies/contract.yaml` — Use per-module approve limits
3. `cerbos/policies/resource_policies/vendor.yaml` — Use per-module conditions
4. `src/api/middlewares.ts` — Better denial reasons with per-module context
5. `cerbos/tests/purchase_order_test.yaml` — Updated tests

## Files Created
6. `docs/INDEX.md` — Master documentation index
7. `docs/permissions/INDEX.md` — Permissions section index
8. `docs/permissions/ACTION_LIMITS.md` — Action limits guide
9. `docs/permissions/AUDIT_TRAIL.md` — Audit trail guide
10. `docs/permissions/ROLES.md` — Roles guide

## Files NOT Changed (no changes needed)
- `src/modules/uam/service.ts` — `getUserActionLimits()` already works correctly
- `src/services/cerbos.ts` — Already passes conditions properly
- `src/admin/components/permission-matrix.tsx` — Already has per-module limit UI
- `src/modules/uam/models/role-permission.ts` — Schema already supports conditions JSON
- Database — No schema changes needed
