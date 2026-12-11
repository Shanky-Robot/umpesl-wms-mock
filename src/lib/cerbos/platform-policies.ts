/**
 * platform-policies.ts
 *
 * Platform-level policy declarations that are NOT owned by any single module.
 * These are seeded once by the seed-cerbos-policies script, before module
 * policies are seeded.
 *
 * PLATFORM_FIELD_POLICY is the TypeScript equivalent of:
 *   cerbos/policies/resource_policies/field_permissions.yaml
 *
 * Once this file is in production and confirmed correct, the YAML file can be
 * removed (it is superseded by DB storage).
 */

import type { ModuleFieldPolicy } from "@cortex/authz"

/**
 * Base field resource policy.
 * Applies cross-module sensitivity rules for all field:* resource kinds.
 * Module-specific policies (field:purchase_order, field:vendor, etc.) can
 * override or extend these rules.
 *
 * Source: cerbos/policies/resource_policies/field_permissions.yaml
 */
export const PLATFORM_FIELD_POLICY: ModuleFieldPolicy = {
  resourceKind: "field",
  version: "default",
  rules: [
    // ── Super admin — full access to all fields ───────────────────────────
    {
      name: "super_admin_all_fields",
      actions: ["view", "edit", "view_masked", "hide"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },

    // ── Public fields — everyone can view ────────────────────────────────
    {
      name: "public_fields_viewable",
      actions: ["view"],
      effect: "EFFECT_ALLOW",
      roles: ["*"],
      condition: {
        match: { expr: "request.resource.attr.sensitivity == 'public'" },
      },
    },

    // ── Internal fields — authenticated users can view ────────────────────
    {
      name: "internal_fields_viewable",
      actions: ["view"],
      effect: "EFFECT_ALLOW",
      roles: ["*"],
      condition: {
        match: { expr: "request.resource.attr.sensitivity == 'internal'" },
      },
    },

    // ── Confidential fields — managers and above ──────────────────────────
    {
      name: "confidential_fields_managers",
      actions: ["view"],
      effect: "EFFECT_ALLOW",
      roles: ["manager", "senior_manager", "director", "finance", "admin"],
      condition: {
        match: {
          expr: "request.resource.attr.sensitivity == 'confidential'",
        },
      },
    },

    // ── Restricted fields — admin and specific roles ──────────────────────
    {
      name: "restricted_fields_admin",
      actions: ["view"],
      effect: "EFFECT_ALLOW",
      roles: ["admin", "hr_admin", "finance_admin"],
      condition: {
        match: {
          expr: "request.resource.attr.sensitivity == 'restricted'",
        },
      },
    },

    // ── Edit permission — based on editable flag ──────────────────────────
    {
      name: "editable_fields",
      actions: ["edit"],
      effect: "EFFECT_ALLOW",
      roles: ["admin", "manager", "editor"],
      condition: {
        match: {
          all: {
            of: [
              { expr: "request.resource.attr.editable == true" },
              {
                expr: "request.resource.attr.sensitivity in ['public', 'internal', 'confidential']",
              },
            ],
          },
        },
      },
    },

    // ── Department-based access ───────────────────────────────────────────
    {
      name: "department_field_access",
      actions: ["view", "edit"],
      effect: "EFFECT_ALLOW",
      roles: ["department_head", "department_manager"],
      condition: {
        match: {
          expr: "request.resource.attr.department == request.principal.attr.department",
        },
      },
    },

    // ── Masked fields — partial view for support roles ────────────────────
    {
      name: "masked_access_for_support",
      actions: ["view_masked"],
      effect: "EFFECT_ALLOW",
      roles: ["viewer", "support", "customer_service"],
      condition: {
        match: {
          expr: "request.resource.attr.sensitivity in ['confidential', 'restricted']",
        },
      },
    },
  ],
}
