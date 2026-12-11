/**
 * Saved Views Module — Authorization Policy Declaration
 *
 * Cerbos governs *action* eligibility (any authenticated user may CRUD their
 * own views). Per-record visibility (private / shared with users / shared with
 * roles) is enforced inside SavedViewsService, since the permission set is
 * stored relationally and is too dynamic for static CEL expressions.
 *
 * All saved-view fields are non-sensitive (filter JSON, name, owner id),
 * so the field policy grants view+edit to any authenticated user.
 *
 * Run `pnpm cerbos:seed` after any change here.
 */

import type { IModulePolicy } from "@cortex/authz"

export const savedViewPolicy: IModulePolicy = {
  resourceKind: "saved_view",
  version: "default",
  derivedRolesImports: [],

  rules: [
    // ── Super admin ───────────────────────────────────────────────────────
    {
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    },

    // ── Any authenticated user may CRUD saved views ───────────────────────
    // Per-record ownership and share-edit checks live inside
    // SavedViewsService (canViewSavedView / canEditSavedView), since the
    // permission set is stored relationally and Cerbos can't introspect it.
    {
      name: "authenticated_crud",
      actions: ["read", "create", "update", "delete", "share"],
      effect: "EFFECT_ALLOW",
      roles: ["*"],
    },
  ],

  // ── Field Definitions ─────────────────────────────────────────────────────
  fieldDefinitions: [
    { fieldName: "id",            displayName: "ID",                category: "system",     sensitivity: "public",   editable: false },
    { fieldName: "resource_key",  displayName: "Resource Key",      category: "system",     sensitivity: "public",   editable: false },
    { fieldName: "name",          displayName: "Name",              category: "basic_info", sensitivity: "public",   editable: true  },
    { fieldName: "owner_id",      displayName: "Owner",             category: "system",     sensitivity: "public",   editable: false },
    { fieldName: "visibility",    displayName: "Visibility",        category: "basic_info", sensitivity: "public",   editable: true  },
    { fieldName: "filter_model",  displayName: "Filters",           category: "content",    sensitivity: "internal", editable: true  },
    { fieldName: "sort_model",    displayName: "Sort",              category: "content",    sensitivity: "internal", editable: true  },
    { fieldName: "is_pinned",     displayName: "Pinned",            category: "basic_info", sensitivity: "public",   editable: true  },
  ],

  // ── Field Policy (field:saved_view) ──────────────────────────────────────
  fieldPolicy: {
    resourceKind: "field:saved_view",
    version: "default",
    rules: [
      {
        name: "super_admin_view_fields",
        actions: ["view", "edit", "view_masked"],
        effect: "EFFECT_ALLOW",
        roles: ["super_admin"],
      },
      // All saved-view fields are non-sensitive — any authenticated user can
      // view them. Edit eligibility is enforced by the service via owner /
      // share permissions, not by field-level rules.
      {
        name: "authenticated_view_all",
        actions: ["view", "edit"],
        effect: "EFFECT_ALLOW",
        roles: ["*"],
      },
    ],
  },
}
