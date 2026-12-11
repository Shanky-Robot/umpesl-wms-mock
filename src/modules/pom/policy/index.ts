/**
 * POM Module — Authorization Policy Declaration
 *
 * Owns all authorization requirements for the Purchase Order Management module:
 *   · purchase_order  resource policy  (was: purchase_order.yaml)
 *   · contract        resource policy  (was: contract.yaml)
 *   · vendor          resource policy  (was: vendor.yaml)
 *   · field:purchase_order policy      (was: field_permissions_po.yaml)
 *   · field:vendor         policy      (was: field_permissions_vendor.yaml)
 *   · pom_derived_roles                (was: derived_roles/pom_roles.yaml)
 *
 * Run `npm run cerbos:seed` after any change here to push updates to Cerbos DB.
 */

import type {
  IModulePolicy,
  DerivedRolesDeclaration,
  FieldDefinition,
} from "@cortex/authz"
import { accessRules, dbDrivenFieldPolicy } from "@cortex/authz"
import { vendorAccess } from "./access"

// ─── Derived Roles ────────────────────────────────────────────────────────────
// Source: cerbos/policies/derived_roles/pom_roles.yaml
// Must be seeded BEFORE any policy that imports them.

export const pomDerivedRoles: DerivedRolesDeclaration = {
  name: "pom_derived_roles",
  definitions: [
    {
      name: "po_owner",
      parentRoles: ["user"],
      condition: { match: { expr: "P.id == R.attr.created_by" } },
    },
    {
      name: "po_department_member",
      parentRoles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "has(P.attr.department)" },
              { expr: "has(R.attr.department)" },
              { expr: "P.attr.department == R.attr.department" },
            ],
          },
        },
      },
    },
    {
      name: "po_assigned_approver",
      parentRoles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "has(R.attr.approver_ids)" },
              { expr: "P.id in R.attr.approver_ids" },
            ],
          },
        },
      },
    },
    {
      name: "po_approver",
      parentRoles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "has(P.attr.approval_limit)" },
              { expr: "has(R.attr.amount)" },
              { expr: "R.attr.amount <= P.attr.approval_limit" },
            ],
          },
        },
      },
    },
    {
      name: "department_manager",
      parentRoles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "has(P.attr.seniority_level)" },
              { expr: 'P.attr.seniority_level in ["manager", "director"]' },
              { expr: "has(P.attr.department)" },
              { expr: "has(R.attr.department)" },
              { expr: "P.attr.department == R.attr.department" },
            ],
          },
        },
      },
    },
    {
      name: "contract_manager",
      parentRoles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "has(R.attr.managed_by)" },
              { expr: "P.id == R.attr.managed_by" },
            ],
          },
        },
      },
    },
    {
      name: "contract_department_member",
      parentRoles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "has(P.attr.department)" },
              { expr: "has(R.attr.department)" },
              { expr: "P.attr.department == R.attr.department" },
            ],
          },
        },
      },
    },
    {
      name: "delegated_approver",
      parentRoles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "has(P.attr.delegation)" },
              { expr: "P.attr.delegation.is_active == true" },
            ],
          },
        },
      },
    },
  ],
}

// ─── Purchase Order Policy ────────────────────────────────────────────────────
// Source: cerbos/policies/resource_policies/purchase_order.yaml
//         cerbos/policies/resource_policies/field_permissions_po.yaml
//         src/config/field-definitions.ts → purchase_order

/** `purchase_order` field catalogue — shared by the policy and its field policy. */
const purchaseOrderFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id",                displayName: "ID",            category: "system",    sensitivity: "public",       editable: false },
  { fieldName: "po_number",         displayName: "PO Number",     category: "basic_info", sensitivity: "public",      editable: false },
  { fieldName: "status",            displayName: "Status",        category: "basic_info", sensitivity: "public",      editable: true  },
  { fieldName: "created_at",        displayName: "Created Date",  category: "basic_info", sensitivity: "public",      editable: false },
  { fieldName: "vendor_id",         displayName: "Vendor",        category: "basic_info", sensitivity: "internal",    editable: true  },
  { fieldName: "subtotal",          displayName: "Subtotal",      category: "financial", sensitivity: "confidential", editable: true  },
  { fieldName: "tax_amount",        displayName: "Tax Amount",    category: "financial", sensitivity: "confidential", editable: true  },
  { fieldName: "total_amount",      displayName: "Total Amount",  category: "financial", sensitivity: "confidential", editable: false },
  { fieldName: "discount",          displayName: "Discount",      category: "financial", sensitivity: "confidential", editable: true  },
  { fieldName: "margin_percentage", displayName: "Margin %",      category: "financial", sensitivity: "restricted",   editable: false },
  { fieldName: "internal_cost",     displayName: "Internal Cost", category: "financial", sensitivity: "restricted",   editable: false },
  { fieldName: "notes",             displayName: "Notes",         category: "metadata",  sensitivity: "internal",     editable: true  },
  { fieldName: "created_by",        displayName: "Created By",    category: "metadata",  sensitivity: "internal",     editable: false },
  { fieldName: "approved_by",       displayName: "Approved By",   category: "metadata",  sensitivity: "internal",     editable: false },
]

export const purchaseOrderPolicy: IModulePolicy = {
  resourceKind: "purchase_order",
  version: "default",
  derivedRolesImports: ["pom_derived_roles"],

  rules: [
    // ── Super admin ───────────────────────────────────────────────────────
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },

    // ── Read / List ───────────────────────────────────────────────────────
    {
      name: "dynamic_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.read == true",
        },
      },
    },
    {
      name: "owner_read",
      actions: ["read"],
      effect: "EFFECT_ALLOW",
      derivedRoles: ["po_owner"],
    },

    // ── Create ────────────────────────────────────────────────────────────
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.create == true",
        },
      },
    },

    // ── Update (draft only) ───────────────────────────────────────────────
    {
      name: "dynamic_update_draft",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "draft"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.update == true",
              },
              {
                expr: "R.attr.department == P.attr.department || (has(P.attr.can_approve_cross_department) && P.attr.can_approve_cross_department == true)",
              },
            ],
          },
        },
      },
    },
    {
      name: "owner_update_draft",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      derivedRoles: ["po_owner"],
      condition: { match: { expr: 'R.attr.status == "draft"' } },
    },

    // ── Delete (draft only) ───────────────────────────────────────────────
    {
      name: "dynamic_delete_draft",
      actions: ["delete"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "draft"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.delete == true",
              },
              {
                expr: 'R.attr.created_by == P.id || (has(P.attr.seniority_level) && P.attr.seniority_level in ["manager", "director"])',
              },
            ],
          },
        },
      },
    },

    // ── Submit ────────────────────────────────────────────────────────────
    {
      name: "dynamic_submit_with_limit",
      actions: ["submit"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "draft"' },
              { expr: "R.attr.created_by == P.id" },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.submit == true",
              },
              {
                expr: "!has(P.attr.custom_conditions) || !has(P.attr.custom_conditions.action_limits) || !has(P.attr.custom_conditions.action_limits.submit) || !has(P.attr.custom_conditions.action_limits.submit.max_amount) || R.attr.amount <= P.attr.custom_conditions.action_limits.submit.max_amount",
              },
            ],
          },
        },
      },
    },

    // ── Approve ───────────────────────────────────────────────────────────
    {
      name: "dynamic_approve_with_conditions",
      actions: ["approve"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.approve == true",
              },
              { expr: 'R.attr.status == "submitted"' },
              { expr: "R.attr.created_by != P.id" },
              // Only the per-action "Max Amount" caps approval. The role-level
              // approval_limit fallback (where 0 meant UNLIMITED, while the UI said
              // "cannot approve") is disabled pending the Approval Workflows redesign.
              {
                expr: "(has(P.attr.custom_conditions) && has(P.attr.custom_conditions.action_limits) && has(P.attr.custom_conditions.action_limits.approve) && has(P.attr.custom_conditions.action_limits.approve.max_amount)) ? R.attr.amount <= P.attr.custom_conditions.action_limits.approve.max_amount : true",
              },
              {
                expr: "!has(P.attr.custom_conditions) || !has(P.attr.custom_conditions.action_limits) || !has(P.attr.custom_conditions.action_limits.approve) || !has(P.attr.custom_conditions.action_limits.approve.min_amount) || R.attr.amount >= P.attr.custom_conditions.action_limits.approve.min_amount",
              },
              {
                expr: "!has(R.attr.department) || !has(P.attr.department) || R.attr.department == P.attr.department || (has(P.attr.can_approve_cross_department) && P.attr.can_approve_cross_department == true) || (has(P.attr.custom_conditions) && has(P.attr.custom_conditions.action_limits) && has(P.attr.custom_conditions.action_limits.approve) && has(P.attr.custom_conditions.action_limits.approve.same_department_only) && P.attr.custom_conditions.action_limits.approve.same_department_only == false)",
              },
            ],
          },
        },
      },
    },
    {
      name: "delegated_approve",
      actions: ["approve"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "submitted"' },
              { expr: "R.attr.created_by != P.id" },
              {
                expr: "has(P.attr.delegation) && P.attr.delegation.is_active == true",
              },
              { expr: "R.attr.amount <= P.attr.delegation.max_amount" },
            ],
          },
        },
      },
    },

    // ── Reject ────────────────────────────────────────────────────────────
    {
      name: "dynamic_reject",
      actions: ["reject"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.reject == true",
              },
              { expr: 'R.attr.status == "submitted"' },
              { expr: "R.attr.created_by != P.id" },
              {
                expr: "!has(R.attr.department) || !has(P.attr.department) || R.attr.department == P.attr.department || (has(P.attr.can_approve_cross_department) && P.attr.can_approve_cross_department == true)",
              },
            ],
          },
        },
      },
    },

    // ── Cancel ────────────────────────────────────────────────────────────
    {
      name: "dynamic_cancel",
      actions: ["cancel"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.cancel == true",
              },
              {
                expr: "!(R.attr.status in ['delivered', 'closed', 'cancelled'])",
              },
              {
                expr: "!has(R.attr.department) || !has(P.attr.department) || R.attr.department == P.attr.department || (has(P.attr.can_approve_cross_department) && P.attr.can_approve_cross_department == true)",
              },
            ],
          },
        },
      },
    },

    // ── Amend ─────────────────────────────────────────────────────────────
    {
      name: "dynamic_amend",
      actions: ["amend"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.amend == true",
              },
              { expr: "R.attr.status in ['approved', 'in_progress']" },
              {
                expr: "!has(R.attr.department) || !has(P.attr.department) || R.attr.department == P.attr.department || (has(P.attr.can_approve_cross_department) && P.attr.can_approve_cross_department == true)",
              },
            ],
          },
        },
      },
    },

    // ── Receive Delivery ──────────────────────────────────────────────────
    {
      name: "dynamic_receive_delivery",
      actions: ["receive_delivery"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.receive_delivery == true",
              },
              {
                expr: "R.attr.status in ['approved', 'in_progress', 'partially_delivered']",
              },
            ],
          },
        },
      },
    },

    // ── Export ────────────────────────────────────────────────────────────
    {
      name: "dynamic_export",
      actions: ["export"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.purchase_order) && P.attr.custom_permissions.purchase_order.export == true",
        },
      },
    },
  ],

  // ── Field Definitions ─────────────────────────────────────────────────────
  // Source: src/config/field-definitions.ts → purchase_order

  fieldDefinitions: purchaseOrderFieldDefinitions,

  // ── Field Policy ──────────────────────────────────────────────────────────
  // Source: cerbos/policies/resource_policies/field_permissions_po.yaml

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`purchase_order.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("purchase_order", purchaseOrderFieldDefinitions),
}

// ─── Contract Policy ──────────────────────────────────────────────────────────
// Source: cerbos/policies/resource_policies/contract.yaml
// No field:contract YAML exists today — field policy created from field sensitivity.

/** `contract` field catalogue — shared by the policy and its field policy. */
const contractFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id",           displayName: "ID",             category: "system",    sensitivity: "public",       editable: false },
  { fieldName: "contract_number", displayName: "Contract No", category: "basic_info", sensitivity: "public",      editable: false },
  { fieldName: "title",        displayName: "Title",          category: "basic_info", sensitivity: "public",      editable: true  },
  { fieldName: "status",       displayName: "Status",         category: "basic_info", sensitivity: "public",      editable: true  },
  { fieldName: "value",        displayName: "Contract Value", category: "financial", sensitivity: "confidential", editable: true  },
  { fieldName: "created_by",   displayName: "Created By",     category: "metadata",  sensitivity: "internal",     editable: false },
  { fieldName: "managed_by",   displayName: "Managed By",     category: "metadata",  sensitivity: "internal",     editable: true  },
  { fieldName: "created_at",   displayName: "Created Date",   category: "system",    sensitivity: "public",       editable: false },
  { fieldName: "expires_at",   displayName: "Expiry Date",    category: "basic_info", sensitivity: "internal",    editable: true  },
]

export const contractPolicy: IModulePolicy = {
  resourceKind: "contract",
  version: "default",
  derivedRolesImports: ["pom_derived_roles"],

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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.read == true",
        },
      },
    },
    {
      name: "manager_read",
      actions: ["read"],
      effect: "EFFECT_ALLOW",
      derivedRoles: ["contract_manager"],
    },
    {
      name: "dynamic_create",
      actions: ["create"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.create == true",
        },
      },
    },
    {
      name: "dynamic_update_draft",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "draft"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.update == true",
              },
            ],
          },
        },
      },
    },
    {
      name: "dynamic_delete_draft",
      actions: ["delete"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "draft"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.delete == true",
              },
            ],
          },
        },
      },
    },
    {
      name: "dynamic_activate",
      actions: ["activate"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "draft"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.activate == true",
              },
            ],
          },
        },
      },
    },
    {
      name: "dynamic_approve_with_limit",
      actions: ["approve"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "draft"' },
              { expr: "R.attr.created_by != P.id" },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.approve == true",
              },
              // Only the per-action "Max Amount" caps approval. The role-level
              // approval_limit fallback (where 0 meant UNLIMITED, while the UI said
              // "cannot approve") is disabled pending the Approval Workflows redesign.
              {
                expr: "(has(P.attr.custom_conditions) && has(P.attr.custom_conditions.action_limits) && has(P.attr.custom_conditions.action_limits.approve) && has(P.attr.custom_conditions.action_limits.approve.max_amount)) ? R.attr.value <= P.attr.custom_conditions.action_limits.approve.max_amount : true",
              },
              {
                expr: "!has(P.attr.custom_conditions) || !has(P.attr.custom_conditions.action_limits) || !has(P.attr.custom_conditions.action_limits.approve) || !has(P.attr.custom_conditions.action_limits.approve.max_contract_value) || R.attr.value <= P.attr.custom_conditions.action_limits.approve.max_contract_value",
              },
            ],
          },
        },
      },
    },
    {
      name: "dynamic_terminate",
      actions: ["terminate"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status == "active"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.terminate == true",
              },
              {
                expr: 'has(P.attr.seniority_level) && P.attr.seniority_level in ["senior", "manager", "director"]',
              },
            ],
          },
        },
      },
    },
    {
      name: "dynamic_renew",
      actions: ["renew"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "R.attr.status in ['active', 'expired']" },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.renew == true",
              },
            ],
          },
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.contract) && P.attr.custom_permissions.contract.export == true",
        },
      },
    },
  ],

  // No field:contract YAML existed — minimal field definitions for future use.
  fieldDefinitions: contractFieldDefinitions,

  // Minimal field policy based on sensitivity tiers (no YAML existed for contract).
  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`contract.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("contract", contractFieldDefinitions),
}

// ─── Vendor Policy ────────────────────────────────────────────────────────────
// Source: cerbos/policies/resource_policies/vendor.yaml
//         cerbos/policies/resource_policies/field_permissions_vendor.yaml
//         src/config/field-definitions.ts → vendor

/** `vendor` field catalogue — shared by the policy and its field policy. */
const vendorFieldDefinitions: FieldDefinition[] = [
  { fieldName: "id",             displayName: "ID",             category: "system",    sensitivity: "public",       editable: false },
  { fieldName: "name",           displayName: "Vendor Name",    category: "basic_info", sensitivity: "public",      editable: true  },
  { fieldName: "code",           displayName: "Vendor Code",    category: "basic_info", sensitivity: "public",      editable: false },
  { fieldName: "status",         displayName: "Status",         category: "basic_info", sensitivity: "public",      editable: true  },
  { fieldName: "email",          displayName: "Email",          category: "contact",   sensitivity: "internal",     editable: true  },
  { fieldName: "phone",          displayName: "Phone",          category: "contact",   sensitivity: "internal",     editable: true  },
  { fieldName: "address",        displayName: "Address",        category: "contact",   sensitivity: "internal",     editable: true  },
  { fieldName: "contact_person", displayName: "Contact Person", category: "contact",   sensitivity: "internal",     editable: true  },
  { fieldName: "tax_id",         displayName: "Tax ID",         category: "financial", sensitivity: "confidential", editable: true,  maskConfig: { type: "partial", showLast: 4 } },
  { fieldName: "bank_details",   displayName: "Bank Details",   category: "financial", sensitivity: "restricted",   editable: true  },
  { fieldName: "credit_limit",   displayName: "Credit Limit",   category: "financial", sensitivity: "confidential", editable: true  },
  { fieldName: "rating",         displayName: "Rating",         category: "metadata",  sensitivity: "internal",     editable: true  },

  // ── Replenishment terms (F5.1) ──────────────────────────────────────
  // Absent from this list until now, which meant the field filter stripped
  // them from every response: the vendor had a lead time and nobody could
  // see it. A field the engine depends on must be visible to the people who
  // set it, or the number it produces cannot be questioned.
  { fieldName: "lead_time_days", displayName: "Lead Time (days)", category: "basic_info", sensitivity: "internal", editable: true  },
  // DERIVED from vendor_lead_time_observation, never typed. Editable false
  // is the guard: a hand-set spread would silently overwrite a measurement
  // and there would be no way to tell the two apart afterwards.
  { fieldName: "lead_time_stddev_days", displayName: "Lead Time Spread (days)", category: "basic_info", sensitivity: "internal", editable: false },
  { fieldName: "lead_time_observation_count", displayName: "Deliveries Measured", category: "basic_info", sensitivity: "internal", editable: false },
  { fieldName: "order_calendar", displayName: "Order Days",      category: "basic_info", sensitivity: "internal",     editable: true  },
  // Commercial terms sit with the other financial fields (SC-2).
  { fieldName: "min_order_value", displayName: "Min Order Value", category: "financial", sensitivity: "confidential", editable: true  },
  { fieldName: "autonomy_level", displayName: "Automation Level", category: "basic_info", sensitivity: "internal",     editable: true  },

  // Risk assessment. Read-only on the general edit (`editable: false`): it
  // changes only through POST /admin/vendors/:id/risk (`vendor.set_risk`).
  { fieldName: "risk_level",     displayName: "Risk Level",     category: "basic_info", sensitivity: "internal",    editable: false },
  { fieldName: "risk_reason",    displayName: "Risk Reason",    category: "basic_info", sensitivity: "internal",    editable: false },
  { fieldName: "risk_assessed_by", displayName: "Risk Assessed By", category: "system", sensitivity: "internal",   editable: false },
  { fieldName: "risk_assessed_at", displayName: "Risk Assessed At", category: "system", sensitivity: "internal",   editable: false },
  { fieldName: "created_by",     displayName: "Created By",     category: "system",    sensitivity: "internal",     editable: false },

  { fieldName: "notes",          displayName: "Notes",          category: "metadata",  sensitivity: "internal",     editable: true  },
  { fieldName: "created_at",     displayName: "Created Date",   category: "system",    sensitivity: "public",       editable: false },
]

export const vendorPolicy: IModulePolicy = {
  resourceKind: "vendor",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && P.attr.custom_permissions.vendor.read == true",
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && P.attr.custom_permissions.vendor.create == true",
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
          all: {
            of: [
              { expr: 'R.attr.status != "blacklisted"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && P.attr.custom_permissions.vendor.update == true",
              },
            ],
          },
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
          all: {
            of: [
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && P.attr.custom_permissions.vendor.delete == true",
              },
              {
                expr: 'has(P.attr.seniority_level) && P.attr.seniority_level in ["manager", "director"]',
              },
            ],
          },
        },
      },
    },
    {
      // Activation is the vendor's go-live, so it carries the risk gate (the
      // former `approve` rule guarded an action with no route and never ran).
      //   - a HIGH-risk vendor needs `can_approve_high_risk`, or a role whose
      //     activation ceiling is itself `high`;
      //   - a role with a `max_risk_level` ceiling activates nothing above it.
      // The creator / risk assessor may not activate: see `vendorAccess`
      // (segregation-of-duties DENY rules below).
      name: "dynamic_activate",
      actions: ["activate"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status != "blacklisted"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && P.attr.custom_permissions.vendor.activate == true",
              },
              {
                expr: "!has(R.attr.risk_level) || R.attr.risk_level != 'high' || (has(P.attr.can_approve_high_risk) && P.attr.can_approve_high_risk == true) || (has(P.attr.custom_conditions) && has(P.attr.custom_conditions.action_limits) && has(P.attr.custom_conditions.action_limits.activate) && has(P.attr.custom_conditions.action_limits.activate.max_risk_level) && P.attr.custom_conditions.action_limits.activate.max_risk_level == 'high')",
              },
              {
                expr: "!(has(P.attr.custom_conditions) && has(P.attr.custom_conditions.action_limits) && has(P.attr.custom_conditions.action_limits.activate) && has(P.attr.custom_conditions.action_limits.activate.max_risk_level)) || !has(R.attr.risk_level) || P.attr.custom_conditions.action_limits.activate.max_risk_level == 'high' || (P.attr.custom_conditions.action_limits.activate.max_risk_level == 'medium' && R.attr.risk_level != 'high') || (P.attr.custom_conditions.action_limits.activate.max_risk_level == 'low' && R.attr.risk_level == 'low')",
              },
            ],
          },
        },
      },
    },
    {
      // Setting the risk level is separate from editing the vendor, so an
      // editor cannot downgrade a vendor past the activation gate.
      name: "dynamic_set_risk",
      actions: ["set_risk"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && has(P.attr.custom_permissions.vendor.set_risk) && P.attr.custom_permissions.vendor.set_risk == true",
        },
      },
    },
    // Segregation of duties on activation — see ./access.ts.
    ...accessRules(vendorAccess),
    {
      name: "dynamic_deactivate",
      actions: ["deactivate"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && P.attr.custom_permissions.vendor.deactivate == true",
        },
      },
    },
    {
      name: "dynamic_blacklist",
      actions: ["blacklist"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          all: {
            of: [
              { expr: 'R.attr.status != "blacklisted"' },
              {
                expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && P.attr.custom_permissions.vendor.blacklist == true",
              },
              {
                expr: 'has(P.attr.seniority_level) && P.attr.seniority_level == "director"',
              },
            ],
          },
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
          expr: "has(P.attr.custom_permissions) && has(P.attr.custom_permissions.vendor) && P.attr.custom_permissions.vendor.export == true",
        },
      },
    },
  ],

  // Source: src/config/field-definitions.ts → vendor

  fieldDefinitions: vendorFieldDefinitions,

  // Source: cerbos/policies/resource_policies/field_permissions_vendor.yaml

  // Field visibility is decided by Cerbos from the DATABASE permission
  // matrix (`vendor.view_financials` / `view_sensitive`), not role names.
  fieldPolicy: dbDrivenFieldPolicy("vendor", vendorFieldDefinitions),
}

// ── F4.1 Distribution policies (see ./distribution.ts) ─────────────────────
export { locationProfilePolicy, vendorItemPolicy } from "./distribution"
export {
  indentPolicy,
  grnPolicy,
  stockMovementPolicy,
  reorderRulePolicy,
  itemProfilePolicy,
  vendorLeadTimeObservationPolicy,
  demandOverridePolicy,
} from "./distribution-flow"

// ── F6.1 Packaging & tier pricing (see ./packaging.ts) ─────────────────────
export {
  packagingUnitPolicy,
  productPackagingPolicy,
  productPackagingPricePolicy,
} from "./packaging"
