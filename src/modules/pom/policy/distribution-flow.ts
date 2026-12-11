/**
 * F4.1 — Authorization for the distribution FLOW (indent → dispatch → receipt).
 *
 * The master data those documents point at lives in `./distribution.ts`. Split
 * because the two have different shapes: masters are administered, documents
 * move through a lifecycle and carry segregation-of-duties rules.
 *
 * Run `pnpm cerbos:seed` after any change here.
 */

import type { IModulePolicy, FieldDefinition } from "@cortex/authz"
import { accessRules, dbDrivenFieldPolicy } from "@cortex/authz"
import { grnAccess, indentAccess, stockMovementAccess } from "./access"

/** `indent` field catalogue — shared by the policy and its field policy. */
const indentFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "indent_number", displayName: "Indent No.", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "store_location_id", displayName: "Store", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "warehouse_location_id", displayName: "Warehouse", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "status", displayName: "Status", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "requested_date", displayName: "Requested On", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "required_by_date", displayName: "Required By", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "requested_by", displayName: "Requested By", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "approved_by", displayName: "Approved By", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "approved_at", displayName: "Approved At", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "notes", displayName: "Notes", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "metadata", displayName: "Metadata", category: "metadata", sensitivity: "internal", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `indent` — store → warehouse requests.
 *
 * Location-scoped (SC-1) by `indentAccess` in ./access.ts: either end may read
 * an indent; the STORE raises, edits, submits and cancels it; the supplying
 * WAREHOUSE approves it. `read_all` (view everywhere) and `manage_all` (act
 * everywhere) are the deliberately harder-to-grant head-office permissions.
 *
 * `submit`, `approve` and `cancel` are distinct actions rather than flavours of
 * `update`, so raising a request and granting it can be held by two different
 * people (SC-5). Collapsing them into `update` would make segregation of duties
 * impossible to express at all — and the requester may never approve their
 * own indent, whatever else they hold (a DENY that binds `super_admin` too).
 */
export const indentPolicy: IModulePolicy = {
  resourceKind: "indent",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    // Scope + segregation of duties — see ./access.ts.
    ...accessRules(indentAccess),
  ],

  fieldDefinitions: indentFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`indent.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("indent", indentFieldDefinitions),
}

/** `grn` field catalogue — shared by the policy and its field policy. */
const grnFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "grn_number", displayName: "GRN No.", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "indent_id", displayName: "Against Indent", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "from_location_id", displayName: "From", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "to_location_id", displayName: "To", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "status", displayName: "Status", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "dispatched_at", displayName: "Dispatched At", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "dispatched_by", displayName: "Dispatched By", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "received_at", displayName: "Received At", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "received_by", displayName: "Received By", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "vehicle_ref", displayName: "Vehicle", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "notes", displayName: "Notes", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "metadata", displayName: "Metadata", category: "metadata", sensitivity: "internal", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
  /*
   * The dispatched lines, returned with the GRN.
   *
   * Undeclared fields are STRIPPED by `fieldFilterMiddleware` before the
   * response leaves the server — silently, with no error. Returning `lines`
   * from the route without this entry meant the list API did all the work of
   * fetching them and the browser never saw one.
   *
   * `public`, matching `grn_number` and the quantities already on the note:
   * what was dispatched is the substance of a dispatch note, not a
   * commercial term. Prices live on the purchase order, not here.
   */
  { fieldName: "lines", displayName: "Lines", category: "basic_info", sensitivity: "public", editable: false },
]

/**
 * `grn` — the dispatch/receipt note.
 *
 * `dispatch` and `receive` sit at opposite ends of the journey: the warehouse
 * sends, the store confirms. One principal holding both can record a delivery
 * that never happened, which is exactly the control SC-5 exists to provide — so
 * they are separate actions even though one document carries both.
 *
 * Location-scoped by `grnAccess` in ./access.ts: either end may read; the
 * sending warehouse dispatches (creating a GRN IS the dispatch) and cancels;
 * the destination store receives — and never the person who dispatched it.
 */
export const grnPolicy: IModulePolicy = {
  resourceKind: "grn",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    // Scope + segregation of duties — see ./access.ts.
    ...accessRules(grnAccess),
  ],

  fieldDefinitions: grnFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`grn.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("grn", grnFieldDefinitions),
}

/** `stock_movement` field catalogue — shared by the policy and its field policy. */
const stockMovementFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "inventory_item_id", displayName: "Item", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "location_id", displayName: "Location", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "quantity", displayName: "Quantity", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "movement_type", displayName: "Type", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "reference_type", displayName: "Document Type", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "reference_id", displayName: "Document", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "occurred_at", displayName: "Occurred On", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "unit_cost", displayName: "Unit Cost", category: "financial", sensitivity: "confidential", editable: false },
  { fieldName: "reason", displayName: "Reason", category: "basic_info", sensitivity: "internal", editable: false },
  { fieldName: "reverses_movement_id", displayName: "Reverses", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "created_by", displayName: "Recorded By", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "created_at", displayName: "Recorded At", category: "system", sensitivity: "public", editable: false },
]

/**
 * `stock_movement` — the demand ledger.
 *
 * There is NO `update` or `delete` action, and there must never be. The absence
 * is load-bearing: the table is append-only at the database layer (SC-4), so
 * granting either would create a permission that cannot be exercised and would
 * mislead whoever granted it into thinking history is editable.
 *
 * `adjust` is what `/admin/stock-adjustments` checks — writing a correction is
 * a different privilege from reading history. `unit_cost` is confidential:
 * movement volumes are operational, what the business paid is not (SC-2).
 */
export const stockMovementPolicy: IModulePolicy = {
  resourceKind: "stock_movement",
  version: "default",
  derivedRolesImports: [],

  rules: [
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },
    // Scope + segregation of duties — see ./access.ts.
    ...accessRules(stockMovementAccess),
  ],

  fieldDefinitions: stockMovementFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`stock_movement.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("stock_movement", stockMovementFieldDefinitions),
}

/** `reorder_rule` field catalogue — shared by the policy and its field policy. */
const reorderRuleFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "inventory_item_id", displayName: "Item", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "location_id", displayName: "Location", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "min_quantity", displayName: "Minimum", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "max_quantity", displayName: "Order Up To", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "safety_stock", displayName: "Safety Stock", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "reorder_point", displayName: "Reorder Point", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "preferred_vendor_id", displayName: "Preferred Vendor", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "review_period_days", displayName: "Review Every (days)", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "consumption_window_days", displayName: "Averaging Window (days)", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "is_active", displayName: "Active", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "metadata", displayName: "Metadata", category: "metadata", sensitivity: "internal", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `reorder_rule` — replenishment policy.
 *
 * Deliberately NOT store-scoped, unlike `indent` and `grn`. Rules are buying
 * policy: who may set a max quantity or a safety buffer is a procurement
 * question, not a question about which branch someone works at. Scoping them by
 * location assignment would let any store user rewrite the warehouse's ordering
 * behaviour for the items they can see.
 *
 * `evaluate` gates reading the suggestions. It is separate from `read` because
 * a suggestion exposes vendor lead times and order quantities — a commercially
 * useful picture that not everyone who can see a rule should get.
 */
export const reorderRulePolicy: IModulePolicy = {
  resourceKind: "reorder_rule",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.reorder_rule) && P.attr.custom_permissions.reorder_rule.read == true",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.reorder_rule) && P.attr.custom_permissions.reorder_rule.create == true",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.reorder_rule) && P.attr.custom_permissions.reorder_rule.update == true",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.reorder_rule) && P.attr.custom_permissions.reorder_rule.delete == true",
        },
      },
    },
    {
      name: "dynamic_evaluate",
      actions: ["evaluate"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.reorder_rule) && P.attr.custom_permissions.reorder_rule.evaluate == true",
        },
      },
    },
  ],

  fieldDefinitions: reorderRuleFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`reorder_rule.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("reorder_rule", reorderRuleFieldDefinitions),
}


/** `item_profile` field catalogue — shared by the policy and its field policy. */
const itemProfileFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "inventory_item_id", displayName: "Item", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "is_perishable", displayName: "Perishable", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "shelf_life_days", displayName: "Shelf Life (days)", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "min_residual_shelf_life_days", displayName: "Min Residual Life", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "storage_class", displayName: "Storage Class", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "service_level_percent", displayName: "Service Level (%)", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "abc_class", displayName: "ABC Class", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "metadata", displayName: "Metadata", category: "metadata", sensitivity: "internal", editable: true },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `item_profile` — replenishment attributes on an item.
 *
 * Master data, administered centrally: shelf life and service level decide how
 * much stock the business carries, so they are not a store-level concern and
 * are deliberately NOT location-scoped.
 */
export const itemProfilePolicy: IModulePolicy = {
  resourceKind: "item_profile",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.item_profile) && P.attr.custom_permissions.item_profile.read == true",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.item_profile) && P.attr.custom_permissions.item_profile.create == true",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.item_profile) && P.attr.custom_permissions.item_profile.update == true",
        },
      },
    },
  ],

  fieldDefinitions: itemProfileFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`item_profile.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("item_profile", itemProfileFieldDefinitions),
}

/** `vendor_lead_time_observation` field catalogue — shared by the policy and its field policy. */
const vendorLeadTimeObservationFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "vendor_id", displayName: "Vendor", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "inventory_item_id", displayName: "Item", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "purchase_order_id", displayName: "Purchase Order", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "submitted_at", displayName: "Ordered", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "first_receipt_at", displayName: "First Receipt", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "full_receipt_at", displayName: "Completed", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "lead_time_days", displayName: "Lead Time (days)", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "was_complete", displayName: "Complete", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "po_origin", displayName: "Order Origin", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "created_at", displayName: "Recorded", category: "system", sensitivity: "public", editable: false },
]

/**
 * `vendor_lead_time_observation` — measured vendor performance.
 *
 * **Read and export only. There is no create, update or delete action, and
 * there should not be.** Observations are written by the receipt workflow from
 * what actually happened; a hand-editable measurement is not a measurement, and
 * the safety stock derived from it would be indefensible the moment anyone
 * asked where the number came from.
 *
 * Corrections come from correcting the underlying delivery, which regenerates
 * the observation — the same principle as the append-only ledger, enforced here
 * by the absence of a permission rather than a database trigger, because this
 * table is derived and rebuildable.
 */
export const vendorLeadTimeObservationPolicy: IModulePolicy = {
  resourceKind: "vendor_lead_time_observation",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor_lead_time_observation) && P.attr.custom_permissions.vendor_lead_time_observation.read == true",
        },
      },
    },
    {
      name: "dynamic_export",
      actions: ["export"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor_lead_time_observation) && P.attr.custom_permissions.vendor_lead_time_observation.export == true",
        },
      },
    },
  ],

  fieldDefinitions: vendorLeadTimeObservationFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`vendor_lead_time_observation.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("vendor_lead_time_observation", vendorLeadTimeObservationFieldDefinitions),
}


/** `demand_override` field catalogue — shared by the policy and its field policy. */
const demandOverrideFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id", displayName: "ID", category: "system", sensitivity: "public", editable: false },
  { fieldName: "inventory_item_id", displayName: "Item", category: "basic_info", sensitivity: "public", editable: false },
  { fieldName: "location_scope", displayName: "Locations", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "date_from", displayName: "From", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "date_to", displayName: "To", category: "basic_info", sensitivity: "public", editable: true },
  { fieldName: "multiplier_bps", displayName: "Multiplier", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "absolute_delta", displayName: "Uplift (units/day)", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "reason", displayName: "Reason", category: "basic_info", sensitivity: "internal", editable: true },
  { fieldName: "created_by", displayName: "Created By", category: "system", sensitivity: "internal", editable: false },
  { fieldName: "created_at", displayName: "Created Date", category: "system", sensitivity: "public", editable: false },
]

/**
 * `demand_override` — declared changes in expected demand.
 *
 * An override directly raises what the engine will buy, so creating one is a
 * spending decision in everything but name. It is separately grantable from
 * editing a replenishment rule for that reason: a category manager who knows a
 * promotion is coming is not necessarily the person trusted to change ordering
 * policy.
 */
export const demandOverridePolicy: IModulePolicy = {
  resourceKind: "demand_override",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.demand_override) && P.attr.custom_permissions.demand_override.read == true",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.demand_override) && P.attr.custom_permissions.demand_override.create == true",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.demand_override) && P.attr.custom_permissions.demand_override.delete == true",
        },
      },
    },
  ],

  fieldDefinitions: demandOverrideFieldDefinitions,

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`demand_override.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("demand_override", demandOverrideFieldDefinitions),
}
