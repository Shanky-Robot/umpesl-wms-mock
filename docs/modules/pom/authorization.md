# POM Authorization

This document describes the Cerbos authorization policies for the Purchase Order Management (POM) module.

## Overview

Authorization is handled using Cerbos, a policy-based access control system. Policies are defined in YAML files and evaluated at runtime to determine if a user can perform an action on a resource.

## Policy Files

| File | Location |
|------|----------|
| POM Derived Roles | `cerbos/policies/derived_roles/pom_roles.yaml` |
| Purchase Order Policy | `cerbos/policies/resource_policies/purchase_order.yaml` |
| Contract Policy | `cerbos/policies/resource_policies/contract.yaml` |
| Policy Tests | `cerbos/tests/purchase_order_test.yaml` |

---

## Derived Roles

Derived roles are dynamically assigned based on conditions evaluated at runtime.

### po_owner

User who created the purchase order.

```yaml
- name: po_owner
  parentRoles: ["user"]
  condition:
    match:
      expr: P.id == R.attr.created_by
```

### po_department_member

User in the same department as the PO.

```yaml
- name: po_department_member
  parentRoles: ["user"]
  condition:
    match:
      expr: P.attr.department == R.attr.department
```

### po_assigned_approver

User assigned as approver for the PO.

```yaml
- name: po_assigned_approver
  parentRoles: ["user"]
  condition:
    match:
      expr: P.id in R.attr.approver_ids
```

### po_approver

Manager with approval authority based on amount limits.

```yaml
- name: po_approver
  parentRoles: ["manager", "finance_manager"]
  condition:
    match:
      expr: R.attr.amount <= P.attr.approval_limit
```

### department_manager

User who manages the department.

```yaml
- name: department_manager
  parentRoles: ["manager"]
  condition:
    match:
      expr: P.attr.manages_department == R.attr.department
```

---

## Purchase Order Permissions

### Permission Matrix

| Action | admin | procurement_manager | procurement_officer | finance_manager | warehouse_staff | Conditions |
|--------|-------|---------------------|---------------------|-----------------|-----------------|------------|
| create | ✅ | ✅ | ✅ | ❌ | ❌ | - |
| read | ✅ | ✅ (dept) | ✅ (dept) | ✅ (dept) | ✅ (dept) | Same department or owner |
| update | ✅ | ✅ (dept) | ✅ (owner) | ❌ | ❌ | Status = draft |
| delete | ✅ | ✅ (dept) | ❌ | ❌ | ❌ | Status = draft |
| submit | ✅ | ❌ | ✅ (owner) | ❌ | ❌ | Status = draft, is owner |
| approve | ✅ | ❌ | ❌ | ✅ (limit) | ❌ | Status = submitted, within limit |
| reject | ✅ | ❌ | ❌ | ✅ (limit) | ❌ | Status = submitted |
| cancel | ✅ | ✅ (dept) | ❌ | ❌ | ❌ | Not delivered/closed/cancelled |
| amend | ✅ | ✅ (dept) | ❌ | ❌ | ❌ | Status = approved/in_progress |
| receive_delivery | ✅ | ❌ | ✅ | ❌ | ✅ | Status = approved/in_progress/partial |

### Action Details

#### create

Create a new purchase order.

```yaml
- actions: ["create"]
  effect: EFFECT_ALLOW
  roles: ["procurement_officer", "procurement_manager", "admin"]
```

#### read

Read/view purchase order details.

```yaml
- actions: ["read"]
  effect: EFFECT_ALLOW
  roles: ["admin"]

- actions: ["read"]
  effect: EFFECT_ALLOW
  derivedRoles: ["po_owner", "po_department_member", "po_assigned_approver"]
```

#### update

Update purchase order (draft only).

```yaml
- actions: ["update"]
  effect: EFFECT_ALLOW
  derivedRoles: ["po_owner"]
  condition:
    match:
      expr: R.attr.status == "draft"
```

#### submit

Submit PO for approval.

```yaml
- actions: ["submit"]
  effect: EFFECT_ALLOW
  derivedRoles: ["po_owner"]
  condition:
    match:
      expr: R.attr.status == "draft"
```

#### approve

Approve a submitted PO.

```yaml
- actions: ["approve"]
  effect: EFFECT_ALLOW
  derivedRoles: ["po_approver", "po_assigned_approver"]
  condition:
    match:
      expr: R.attr.status == "submitted"

- actions: ["approve"]
  effect: EFFECT_ALLOW
  roles: ["finance_manager"]
  condition:
    match:
      all:
        of:
          - expr: R.attr.status == "submitted"
          - expr: R.attr.amount <= P.attr.approval_limit
```

#### receive_delivery

Record delivery for PO.

```yaml
- actions: ["receive_delivery"]
  effect: EFFECT_ALLOW
  roles: ["admin", "warehouse_staff", "procurement_officer"]
  condition:
    match:
      expr: "R.attr.status in ['approved', 'in_progress', 'partially_delivered']"
```

---

## Contract Permissions

### Permission Matrix

| Action | admin | procurement_manager | legal_officer | Conditions |
|--------|-------|---------------------|---------------|------------|
| create | ✅ | ✅ | ✅ | - |
| read | ✅ | ✅ (dept) | ✅ (dept) | Same department |
| update | ✅ | ✅ | ✅ | Status = draft |
| delete | ✅ | ❌ | ❌ | Status = draft |
| activate | ✅ | ✅ | ❌ | Status = draft, has required fields |
| terminate | ✅ | ✅ | ✅ | Status = active |

---

## Principal Attributes

When making authorization checks, include these principal attributes:

```typescript
const principal = {
  id: user.id,
  roles: user.roles, // e.g., ["procurement_officer", "user"]
  attr: {
    department: user.department,          // e.g., "procurement"
    manages_department: user.manages,     // e.g., "procurement" (for managers)
    approval_limit: user.approvalLimit,   // e.g., 200000
  }
}
```

## Resource Attributes

When making authorization checks, include these resource attributes:

```typescript
const resource = {
  kind: "purchase_order",
  id: po.id,
  attr: {
    status: po.status,
    created_by: po.created_by,
    department: po.department,
    vendor_id: po.vendor_id,
    amount: po.total_amount,
    approver_ids: po.approver_ids || [],
  }
}
```

---

## Integration Example

### API Route with Authorization

```typescript
import { GRPC as Cerbos } from "@cerbos/grpc"

const cerbos = new Cerbos("localhost:3593", { tls: false })

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const user = req.user // From authentication middleware

  // Build principal
  const principal = {
    id: user.id,
    roles: user.roles,
    attr: {
      department: user.department,
      approval_limit: user.approvalLimit,
    }
  }

  // Build resource
  const po = await pomService.retrievePurchaseOrder(req.params.id)
  const resource = {
    kind: "purchase_order",
    id: po.id,
    attr: {
      status: po.status,
      created_by: po.created_by,
      department: po.department,
      amount: po.total_amount,
    }
  }

  // Check permission
  const decision = await cerbos.checkResource({
    principal,
    resource,
    actions: ["approve"],
  })

  if (!decision.isAllowed("approve")) {
    return res.status(403).json({ message: "Not authorized to approve this PO" })
  }

  // Proceed with approval
  // ...
}
```

---

## Testing Policies

### Run Policy Tests

```bash
docker run --rm \
  -v $(pwd)/cerbos:/policies \
  ghcr.io/cerbos/cerbos:latest \
  compile /policies
```

### Test Case Example

```yaml
tests:
  - name: "PO owner can submit draft PO"
    input:
      principals: ["procurement_officer"]
      resources: ["draft_po"]
      actions: ["submit"]
    expected:
      - principal: "procurement_officer"
        resource: "draft_po"
        actions:
          submit: EFFECT_ALLOW
```

---

## Integration Status

> **Note:** Authorization checks are currently placeholders in the API routes. Full integration requires:
>
> 1. Cerbos server running
> 2. UAM (User Access Management) module for user/role management
> 3. Authentication middleware providing user context
>
> See TODO comments in API routes for integration points.
