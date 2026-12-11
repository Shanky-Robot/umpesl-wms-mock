/**
 * F4.1 — Distribution authorization policies (warehouse → store).
 *
 * Split out of `policy/index.ts`, which is already ~1100 lines covering the
 * procurement side. Same module, same seeder — see `seed-cerbos-policies.ts`.
 *
 * Run `pnpm cerbos:seed` after any change here.
 */

import type { IModulePolicy, FieldDefinition } from "@cortex/authz"
import { dbDrivenFieldPolicy } from "@cortex/authz"

/** `location_profile` field catalogue — shared by the policy and its field policy. */
const locationProfileFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "stock_location_id", displayName: "Location", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "location_type", displayName: "Type", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "code", displayName: "Code", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "parent_location_id", displayName: "Supplied By", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "is_active", displayName: "Active", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "metadata", displayName: "Metadata", category: "metadata", sensitivity: "internal", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `location_profile` — warehouses and stores.
 *
 * Reads are deliberately NOT scoped by assignment: a store user must be able to
 * see the warehouse that supplies them, and scoping reads would break the indent
 * flow. Writes stay with administrators — creating a location is a master-data
 * act, not a store operation.
 */
export const locationProfilePolicy: IModulePolicy = {
  resourceKind: "location_profile",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.location_profile) && P.attr.custom_permissions.location_profile.read == true",
        },
      },
    },
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.location_profile) && P.attr.custom_permissions.location_profile.create == true",
        },
      },
    },
    {
      name: "dynamic_update",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.location_profile) && P.attr.custom_permissions.location_profile.update == true",
        },
      },
    },
  ],

  fieldDefinitions: locationProfileFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`location_profile.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("location_profile", locationProfileFieldDefinitions),
}

/** `vendor_item` field catalogue — shared by the policy and its field policy. */
const vendorItemFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "vendor_id", displayName: "Vendor", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "inventory_item_id", displayName: "Item", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "vendor_sku", displayName: "Vendor SKU", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "unit_price", displayName: "Unit Price", category: "financial", sensitivity: "confidential", editable: true },
  { fieldName: "currency", displayName: "Currency", category: "financial", sensitivity: "internal", editable: true },
  { fieldName: "lead_time_days", displayName: "Lead Time (days)", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "min_order_quantity", displayName: "Min Order Qty", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "order_multiple", displayName: "Order Multiple", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "is_preferred", displayName: "Preferred", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "is_active", displayName: "Active", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `vendor_item` — item ↔ vendor sourcing.
 *
 * The commercially sensitive part is the PRICE, not the mapping. A store user
 * legitimately needs to know an item has a supplier and how long it takes to
 * arrive; they must not see what the business pays for it (SC-2).
 *
 * That is a FIELD-level restriction, so the record stays readable with
 * `unit_price` stripped. Denying the whole record would be the wrong shape of
 * refusal and would break legitimate store-side reads.
 */
export const vendorItemPolicy: IModulePolicy = {
  resourceKind: "vendor_item",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor_item) && P.attr.custom_permissions.vendor_item.read == true",
        },
      },
    },
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor_item) && P.attr.custom_permissions.vendor_item.create == true",
        },
      },
    },
    {
      name: "dynamic_update",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor_item) && P.attr.custom_permissions.vendor_item.update == true",
        },
      },
    },
    {
      name: "dynamic_delete",
      actions: ["delete"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor_item) && P.attr.custom_permissions.vendor_item.delete == true",
        },
      },
    },
  ],

  fieldDefinitions: vendorItemFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`vendor_item.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("vendor_item", vendorItemFieldDefinitions),
}
