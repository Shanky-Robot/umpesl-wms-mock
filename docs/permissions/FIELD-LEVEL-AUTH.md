# Field-Level Authorization

> Controlling visibility and editability of individual data fields per role

---

## Overview

Field-level authorization lets you decide, per role, whether a user can **see**, **edit**, or must have **hidden or masked** any individual field on a record. It is layered on top of action-level permissions (Cerbos) — a user must already have `read` or `update` access to a resource before field-level rules apply.

### Key concepts

| Term | Meaning |
|---|---|
| **Field Definition** | Registry entry describing a field: what module it belongs to, its sensitivity, and its default permission |
| **Role Field Permission** | An override stored per role that changes the default permission for a specific field |
| **Effective Permission** | The resolved permission for a user — merges all their roles, highest level wins |
| **Sensitivity** | Classification of how sensitive a field is (`public` → `secret`) |
| **Permission Level** | What a user can do with a field (`hidden` → `full`) |

---

## Permission Levels

From least to most permissive:

| Level | Numeric rank | User sees field? | User can edit? |
|---|---|---|---|
| `hidden` | 0 | No — field is removed from the response entirely | No |
| `masked` | 1 | Yes — but value is obscured (e.g. `****1234`) | No |
| `view` | 2 | Yes — full value shown | No |
| `edit` | 3 | Yes — full value shown | Yes |
| `full` | 4 | Yes — full value shown | Yes (no further restrictions) |

**Multi-role rule:** when a user has multiple roles, the **highest** permission level across all roles wins for each field.

---

## Sensitivity Levels

Sensitivity is a classification on the field definition itself. It influences the `default_permission` you should assign and is shown in the UI to help administrators make decisions.

| Level | Description | Typical default permission |
|---|---|---|
| `public` | Safe to show anyone | `view` |
| `internal` | Staff-only, not customer-facing | `view` or `edit` |
| `confidential` | Restricted within the org (e.g. financials) | `view` (restricted roles get `hidden`) |
| `restricted` | High sensitivity, need-to-know only | `hidden` |
| `secret` | Highest classification (e.g. keys, bank details) | `hidden` |

---

## Database Tables

| Table | Purpose |
|---|---|
| `mo_field_definition` | Registry of all controlled fields |
| `mo_role_field_permission` | Per-role overrides |
| `mo_field_access_log` | Audit trail for sensitive field access |

---

## How It Works at Runtime

When a user makes a `GET` request to a protected resource (e.g. `GET /admin/vendors/:id`):

1. **Authorization middleware** checks Cerbos — must have `read` on `vendor`
2. **Field filter middleware** intercepts `res.json()` before it sends
3. It loads the user's roles and calls `getFieldPermissions(roleIds, "vendor")`
4. Iterates every field in the response object:
   - `hidden` → field is removed
   - `masked` → field value is replaced with masked version
   - `view` / `edit` / `full` → field passes through unchanged
5. A `_fieldMeta` object is attached to the response showing which fields were hidden/masked/editable

On `PUT`/`PATCH`/`POST` write operations:

1. **Field validate middleware** runs before the route handler
2. It calls `validateUpdatePayload(req.body, context)` which strips any field the user can't `edit`
3. Stripped fields are silently removed (logged as a warning server-side, not returned as an error)

---

## Default Field Definitions (Seeded)

The system ships with 40 pre-defined fields across 4 modules. Seed them via:

**Admin UI:** System → Field Definitions → Seed Defaults button

**API:**
```bash
POST /admin/field-definitions/seed
```

### Purchase Order fields

| Field | Category | Sensitivity | Default permission |
|---|---|---|---|
| `po_number` | basic_info | public | view |
| `status` | basic_info | public | view |
| `created_at` | basic_info | public | view |
| `vendor_id` | basic_info | public | view |
| `subtotal` | financial | confidential | view |
| `tax_amount` | financial | confidential | view |
| `total_amount` | financial | confidential | view |
| `discount` | financial | confidential | view |
| `margin_percentage` | financial | **restricted** | **hidden** |
| `internal_cost` | financial | **restricted** | **hidden** |
| `notes` | metadata | internal | edit |
| `tags` | metadata | internal | edit |
| `created_by` | metadata | internal | view |
| `approved_by` | metadata | internal | view |
| `internal_reference` | system | **restricted** | **hidden** |
| `audit_trail` | system | **restricted** | **hidden** |

### Vendor fields

| Field | Category | Sensitivity | Default permission |
|---|---|---|---|
| `name` | basic_info | public | view |
| `vendor_code` | basic_info | public | view |
| `status` | basic_info | public | view |
| `email` | contact | internal | view |
| `phone` | contact | internal | view |
| `bank_details` | financial | **restricted** | **hidden** |
| `credit_limit` | financial | **restricted** | **hidden** |
| `tax_id` | financial | confidential | **masked** (last 4 shown) |
| `rating` | metadata | internal | view |

### Contract fields

| Field | Category | Sensitivity | Default permission |
|---|---|---|---|
| `contract_number` | basic_info | public | view |
| `title` | basic_info | public | view |
| `status` | basic_info | public | view |
| `total_value` | financial | confidential | view |
| `start_date` | dates | internal | view |
| `end_date` | dates | internal | view |
| `terms_and_conditions` | content | internal | view |

### Document fields

| Field | Category | Sensitivity | Default permission |
|---|---|---|---|
| `filename` | basic_info | public | view |
| `document_type` | basic_info | public | view |
| `file_size` | basic_info | public | view |
| `storage_url` | system | **restricted** | **hidden** |
| `ocr_text` | content | confidential | view |
| `ai_summary` | content | internal | view |

---

## Adding New Fields

### Step 1 — Create the field definition

The field definition is the registry entry. Create it via the Admin UI or the API.

**Via Admin UI:**

1. Navigate to **System → Field Definitions**
2. Click **Add Field**
3. Fill in:
   - **Module** — which resource this field belongs to (e.g. `purchase_order`, `vendor`, `contract`, `document`)
   - **Field Name** — must exactly match the key in the API response (e.g. `margin_percentage`)
   - **Display Name** — human-readable label shown in the admin UI
   - **Field Type** — `string`, `number`, `boolean`, `date`, `datetime`, `json`, `array`, `relation`
   - **Sensitivity** — choose the sensitivity level
   - **Category** — optional grouping (e.g. `financial`, `basic_info`, `metadata`)
   - **Default Permission** — the baseline permission all roles start with
   - **Mask Config** — only needed if default permission is `masked`
   - **Sort Order** — display order in the role permission editor
4. Click **Save**

**Via API:**
```bash
POST /admin/field-definitions
Content-Type: application/json

{
  "module": "purchase_order",
  "field_name": "supplier_ref",
  "display_name": "Supplier Reference",
  "description": "Vendor's internal reference number for this order",
  "field_type": "string",
  "sensitivity": "internal",
  "category": "basic_info",
  "default_permission": "view",
  "sort_order": 5
}
```

**Via seed file** (for fields that should always exist after a fresh install):

Add the definition to the `DEFAULT_FIELD_DEFINITIONS` array, which now lives in the **`@cortex/uam`** package (`src/seed/field-definitions.ts` inside that package, re-exported from its root) rather than in this repo:

```typescript
// @cortex/uam → src/seed/field-definitions.ts  (edit in cortex-core)
{
  module: "purchase_order",
  field_name: "supplier_ref",
  display_name: "Supplier Reference",
  description: "Vendor's internal reference number for this order",
  field_type: FieldType.STRING,
  sensitivity: FieldSensitivity.INTERNAL,
  category: "basic_info",
  default_permission: FieldPermissionLevel.VIEW,
  sort_order: 5,
},
```

The seed operation is idempotent — re-running it will not create duplicates.

### Step 2 — Set role permissions for the new field

After adding the definition, every role starts with the `default_permission` you set. Roles that should see different behaviour need an override.

**Via Admin UI:**

1. Navigate to **System → Roles → [role name]**
2. Click the **Field Permissions** tab
3. Select the module from the dropdown
4. Find your new field in the table
5. Change the **Role Override** dropdown from `— default —` to the desired level
6. Click **Save Field Permissions**

**Via API:**
```bash
PUT /admin/roles/:roleId/field-permissions
Content-Type: application/json

{
  "module": "purchase_order",
  "permissions": [
    {
      "field_definition_id": "<id from step 1>",
      "permission": "hidden",
      "reason": "Supplier ref is internal only"
    }
  ]
}
```

To get the `field_definition_id`, fetch the field definitions:
```bash
GET /admin/field-definitions?module=purchase_order
```

### Step 3 — Verify the field is enforced

Check that a user in that role cannot see the field:

```bash
GET /admin/me/field-permissions?module=purchase_order
```

The response shows the effective permission for each field:
```json
{
  "user_id": "usr_...",
  "module": "purchase_order",
  "roles": [{ "id": "role_...", "name": "Materials Manager" }],
  "permissions": [
    {
      "fieldName": "supplier_ref",
      "permission": "hidden",
      "canView": false,
      "canEdit": false,
      "isMasked": false
    }
  ]
}
```

---

## Masking Configuration

When a field's permission is `masked`, you can configure exactly how the value is obscured.

| Mask type | Behaviour | Config |
|---|---|---|
| `full` | Replaces entire value with `*` characters | `{ "type": "full" }` |
| `partial` | Shows first/last N characters | `{ "type": "partial", "show_last": 4, "char": "*" }` |
| `hash` | Replaces with an 8-character SHA-256 prefix | `{ "type": "hash" }` |
| `custom` | Uses a fixed placeholder string | `{ "type": "custom", "custom_mask": "REDACTED" }` |

**Example — show only last 4 digits of a tax ID:**
```json
{
  "default_permission": "masked",
  "mask_config": {
    "type": "partial",
    "show_last": 4,
    "char": "*"
  }
}
```

Role-level overrides can also supply a `mask_config_override` to change masking behaviour for a specific role.

---

## API Reference

### Field Definitions

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/admin/field-definitions` | List all field definitions. Filter by `module`, `sensitivity`, `category` |
| `POST` | `/admin/field-definitions` | Create a new field definition |
| `GET` | `/admin/field-definitions/:id` | Get a single field definition |
| `PUT` | `/admin/field-definitions/:id` | Update a field definition |
| `DELETE` | `/admin/field-definitions/:id` | Deactivate a field definition (soft delete) |
| `POST` | `/admin/field-definitions/seed` | Seed all default field definitions (idempotent) |

### Role Field Permissions

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/admin/roles/:id/field-permissions?module=X` | Get a role's field permissions for a module |
| `PUT` | `/admin/roles/:id/field-permissions` | Set a role's field permissions for a module (bulk replace) |

### User Field Permissions

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/admin/me/field-permissions?module=X` | Get the current user's effective field permissions for a module |

### Audit Log

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/admin/field-access-log` | Query the field access audit log |

---

## React Hooks and Components

### `useFieldPermissions(module)`

Fetches the current user's effective field permissions. Results are cached in memory (60 second TTL).

```typescript
import { useFieldPermissions } from "../hooks/use-field-permissions"

const { canView, canEdit, isMasked, isHidden, editableFields, loading } =
  useFieldPermissions("purchase_order")

if (canView("margin_percentage")) {
  // show the field
}
if (canEdit("notes")) {
  // render as editable input
}
```

### `<FieldGuard>`

Conditionally renders children based on field visibility.

```tsx
import { FieldGuard } from "../components/field-guard"

<FieldGuard module="purchase_order" field="margin_percentage">
  <span>{record.margin_percentage}%</span>
</FieldGuard>

// With a fallback when field is hidden:
<FieldGuard
  module="purchase_order"
  field="margin_percentage"
  fallback={<span className="text-gray-400">Restricted</span>}
>
  <span>{record.margin_percentage}%</span>
</FieldGuard>
```

### `<SecureField>`

Handles view/masked/hidden automatically for a single value.

```tsx
import { SecureField } from "../components/secure-field"

<SecureField
  module="vendor"
  field="tax_id"
  value={vendor.tax_id}
/>
// Renders: "***1234" if masked, nothing if hidden, full value if view/edit
```

### `<SecureForm>` / `<SecureInput>`

Form wrapper that automatically strips non-editable fields on submit.

```tsx
import { SecureForm, SecureInput } from "../components/secure-form"

<SecureForm module="purchase_order" onSubmit={handleSubmit}>
  <SecureInput field="notes" label="Notes">
    <Input value={formData.notes} onChange={...} />
  </SecureInput>
  {/* Input is disabled if user lacks edit permission */}
</SecureForm>
```

---

## Audit Log

Every time a field with `confidential`, `restricted`, or `secret` sensitivity is accessed, an entry is written to `mo_field_access_log`.

View the audit log at **System → Field Access Log** or via API:

```bash
GET /admin/field-access-log?module=vendor&access_granted=false
```

Log entries record: user, role(s), module, record ID, field name, access type, permission applied, IP address, and timestamp.

---

## Troubleshooting

**Field is visible even though I set it to `hidden`**

- Check that field definitions have been seeded: `GET /admin/field-definitions?module=<module>` — if empty, run the seed
- Confirm the role override was saved: `GET /admin/roles/:id/field-permissions?module=<module>`
- Verify the user has that role assigned
- The field filter only runs on `GET` requests — write responses are not filtered

**Field name doesn't match**

The `field_name` in the field definition must exactly match the JSON key in the API response. If the API returns `{ "vendor_id": "..." }`, the field name must be `vendor_id`, not `vendor`.

**New field not appearing in the role permission editor**

The role permission editor lists fields from `GET /admin/field-definitions?module=X`. If a new field isn't showing, it hasn't been created yet — go to System → Field Definitions and add it, or re-run the seed if you added it to the seed file.

**Seed didn't add my new field**

The seed is idempotent per `(module, field_name)` pair — it won't update existing definitions. If you changed a field's sensitivity or default permission in the seed file, you need to update the existing record via `PUT /admin/field-definitions/:id`.
