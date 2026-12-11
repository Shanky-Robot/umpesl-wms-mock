/**
 * F6.1 — Packaging and tier-pricing authorization policies.
 *
 * Split out of `policy/index.ts` for the same reason the distribution policies
 * were: that file is already ~1150 lines. Same module, same seeder.
 *
 * **The split of sensitivity across these three resources is the point.** The
 * ladder is operational data — a warehouse clerk needs to know a case holds 24,
 * and hiding that breaks picking. The rates are financial: `rate`, `margin_pct`
 * and `discount_pct` are marked `confidential` and gated behind
 * `view_financials`, matching how `vendor_item.unit_price` is already treated.
 * Somebody who may read a price must not automatically read the margin that
 * produced it.
 *
 * Run `pnpm cerbos:seed` after any change here.
 */

import type { IModulePolicy, FieldDefinition } from "@cortex/authz"
import { dbDrivenFieldPolicy } from "@cortex/authz"

/** The four CRUD rules every resource here shares, generated per resource. */
const dynamicRules = (resource: string) =>
  (["read", "create", "update", "delete"] as const).map((action) => ({
    name: `dynamic_${action}`,
    actions: action === "read" ? ["read", "list"] : [action],
    effect: "EFFECT_ALLOW" as const,
    roles: ["user"],
    condition: {
      match: {
        expr:
          `has(P.attr.custom_permissions) && has(P.attr.custom_permissions.${resource}) && ` +
          `P.attr.custom_permissions.${resource}.${action} == true`,
      },
    },
  }))

const superAdmin = {
  name: "super_admin_full_access",
  actions: ["*"],
  effect: "EFFECT_ALLOW" as const,
  roles: ["super_admin"],
}

const superAdminFields = (resource: string) => ({
  name: `super_admin_${resource}_fields`,
  actions: ["view", "edit", "view_masked"],
  effect: "EFFECT_ALLOW" as const,
  roles: ["super_admin"],
})

const publicInternalViewable = (resource: string) => ({
  name: `${resource}_public_internal_viewable`,
  actions: ["view"],
  effect: "EFFECT_ALLOW" as const,
  roles: ["*"],
  condition: {
    match: { expr: "request.resource.attr.sensitivity in ['public', 'internal']" },
  },
})

/** `packaging_unit` field catalogue — shared by the policy and its field policy. */
const packagingUnitFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "code", displayName: "Code", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "name", displayName: "Name", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "description", displayName: "Description", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "is_active", displayName: "Active", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "metadata", displayName: "Metadata", category: "metadata", sensitivity: "internal", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `packaging_unit` — the UoM master.
 *
 * Reads are open to any authenticated principal on purpose. Unit names appear on
 * every order line, picking list and invoice; scoping them would break documents
 * for users who have every right to read the document itself. Writes are
 * master-data acts and stay behind an explicit permission.
 */
export const packagingUnitPolicy: IModulePolicy = {
  resourceKind: "packaging_unit",
  version: "default",
  derivedRolesImports: [],

  rules: [superAdmin, ...dynamicRules("packaging_unit")],

  fieldDefinitions: packagingUnitFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`packaging_unit.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("packaging_unit", packagingUnitFieldDefinitions),
}

/** `product_packaging` field catalogue — shared by the policy and its field policy. */
const productPackagingFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "inventory_item_id", displayName: "Item", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "packaging_unit_id", displayName: "Unit", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "tier", displayName: "Tier", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "conversion_factor", displayName: "Units per Pack", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "is_default_sales_unit", displayName: "Default Sales Unit", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "gtin", displayName: "GTIN", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "is_active", displayName: "Active", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "metadata", displayName: "Metadata", category: "metadata", sensitivity: "internal", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `product_packaging` — the per-product ladder.
 *
 * Operational rather than financial: a conversion factor tells you how many
 * bottles are in a case, which is exactly what a picker, a receiver and a
 * reporting query all need. It is marked `internal`, not `confidential`.
 *
 * Writes are consequential in a way the sensitivity does not convey — changing a
 * factor reprices every future line — so that protection lives in the audit
 * trail and the service's immutability rule, not in field masking.
 */
export const productPackagingPolicy: IModulePolicy = {
  resourceKind: "product_packaging",
  version: "default",
  derivedRolesImports: [],

  rules: [superAdmin, ...dynamicRules("product_packaging")],

  fieldDefinitions: productPackagingFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`product_packaging.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("product_packaging", productPackagingFieldDefinitions),
}

/** `product_packaging_price` field catalogue — shared by the policy and its field policy. */
const productPackagingPriceFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "product_packaging_id", displayName: "Packaging", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "rate", displayName: "Rate", category: "financial", sensitivity: "confidential", editable: true },
  { fieldName: "currency", displayName: "Currency", category: "financial", sensitivity: "public", editable: true },
  { fieldName: "basis", displayName: "Pricing Basis", category: "financial", sensitivity: "internal", editable: true },
  { fieldName: "margin_pct", displayName: "Margin %", category: "financial", sensitivity: "confidential", editable: true },
  { fieldName: "discount_pct", displayName: "Discount %", category: "financial", sensitivity: "confidential", editable: true },
  { fieldName: "is_derived", displayName: "Derived", category: "basic_info", sensitivity: "internal", editable: false },
  { fieldName: "segment_ref", displayName: "Customer Segment", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "valid_from", displayName: "Valid From", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "valid_to", displayName: "Valid To", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "metadata", displayName: "Metadata", category: "metadata", sensitivity: "internal", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `product_packaging_price` — the rates.
 *
 * `rate`, `margin_pct` and `discount_pct` are `confidential` and withheld unless
 * the principal explicitly holds `view_financials` — the same treatment
 * `vendor_item.unit_price` gets, for the same reason. An order desk that may
 * quote a price does not thereby earn the right to see the margin.
 *
 * `is_derived` stays `internal`: knowing whether a rate was typed or calculated
 * reveals nothing about the money, and hiding it would make the audit view
 * useless to the people who need it most.
 */
export const productPackagingPricePolicy: IModulePolicy = {
  resourceKind: "product_packaging_price",
  version: "default",
  derivedRolesImports: [],

  rules: [superAdmin, ...dynamicRules("product_packaging_price")],

  fieldDefinitions: productPackagingPriceFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`product_packaging_price.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("product_packaging_price", productPackagingPriceFieldDefinitions),
}
