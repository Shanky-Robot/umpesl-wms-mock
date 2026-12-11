# Permissions & Access Control

> Complete guide to the role-based access control system

---

## Overview

The Cortex uses **Cerbos** for fine-grained access control with:

- **Role-Based Access Control (RBAC)** — Users are assigned roles
- **Attribute-Based Access Control (ABAC)** — Decisions based on attributes (department, seniority, etc.)
- **Per-Module Action Limits** — Different limits for each module and action
- **Audit Trail** — Complete history of all access decisions

---

## Quick Links

| Topic | Description |
|---|---|
| [Roles](./ROLES.md) | Creating and managing roles |
| [Action Limits](./ACTION_LIMITS.md) | Setting per-module, per-action limits |
| [Adding New Modules](./ADDING_MODULES.md) | Integrating a new module into the permission system |
| [Audit Trail](./AUDIT_TRAIL.md) | Viewing and exporting audit logs |
| [Cerbos Setup](../CERBOS.md) | Authorization engine configuration |

---

## Permission Model

```
USER
  |
  +-- Has ROLES (e.g., "Materials Manager")
  |
  +-- Each ROLE has MODULE PERMISSIONS:

      +------------------------------------------+
      | Purchase Orders Module                    |
      +------------------------------------------+
      | Read    - No limit                        |
      | Create  - Max Rs 5,00,000                 |
      | Submit  - Max Rs 5,00,000                 |
      | Approve - Max Rs 1,00,000 (not own, dept) |
      | Delete  - Not allowed                     |
      +------------------------------------------+

      +------------------------------------------+
      | Vendors Module                            |
      +------------------------------------------+
      | Read    - No limit                        |
      | Create  - Allowed                         |
      | Approve - Only low/medium risk            |
      | Delete  - Not allowed                     |
      +------------------------------------------+

      +------------------------------------------+
      | Contracts Module                          |
      +------------------------------------------+
      | Read    - No limit                        |
      | Create  - Max Rs 50,00,000                |
      | Approve - Not allowed                     |
      +------------------------------------------+
```

---

## How It Works

1. **User makes a request** (e.g., POST /admin/purchase-orders/po_001/approve)
2. **Middleware intercepts** and extracts: user ID, resource type, action, resource ID
3. **UAM service loads**: user roles, permissions, per-module action limits, delegation info
4. **Cerbos evaluates** the policy with all attributes and conditions
5. **Decision logged** to `mo_permission_audit_log` table
6. **Request allowed or denied** with human-readable reason

---

## Common Scenarios

| Scenario | Solution | Documentation |
|---|---|---|
| User needs to approve up to Rs 1L in POs | Set approve limit on PO module | [Action Limits](./ACTION_LIMITS.md) |
| User should not approve their own requests | Enable "exclude own" condition | [Action Limits](./ACTION_LIMITS.md#conditions) |
| Manager on leave needs to delegate | Use delegation feature | [Roles](./ROLES.md#delegation) |
| Need to see who approved what | View audit trail | [Audit Trail](./AUDIT_TRAIL.md) |
| User needs different limits per module | Set per-module action limits | [Action Limits](./ACTION_LIMITS.md) |
