/**
 * Cerbos policies for the notification-registry resources.
 *
 * Owns:
 *   · notification_event        — admin-managed catalog of dispatchable events
 *   · notification_section      — UI grouping for events
 *   · field:notification_event  — field policy
 *   · field:notification_section — field policy
 *
 * Why this lives in cortex-base (not in the @medusajs/notification-registry
 * package): the package's policy/index.ts is a reference template, but the
 * actual policies use cortex-base's `IModulePolicy` shape + builders, which
 * are project-specific. Same pattern as every other module's policy.
 *
 * Run `pnpm cerbos:seed` after any change here to push updates to Cerbos DB.
 */

import {
  resourcePolicy,
  fieldPolicy,
  fieldDef,
  rule,
} from "@cortex/authz"
import type { IModulePolicy } from "@cortex/authz"

// ─── notification_event (resource) ────────────────────────────────────────

export const notificationEventPolicy: IModulePolicy = resourcePolicy({
  resourceKind: "notification_event",
  version: "default",
  derivedRolesImports: [],

  rules: [
    // Super admin: full access (create/update/delete events from UI)
    rule({
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    }),

    // Any authenticated user: read/list — needed so the user-prefs UI can
    // enumerate events.
    rule({
      name: "authenticated_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
    }),

    // Dynamic: users with explicit notification_event write permissions
    // (granted via UAM custom_permissions) may update / create / delete.
    rule({
      name: "dynamic_write",
      actions: ["create", "update", "delete"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr:
            "has(P.attr.custom_permissions) && " +
            "has(P.attr.custom_permissions.notification_event) && " +
            "P.attr.custom_permissions.notification_event.update == true",
        },
      },
    }),
  ],

  fieldPolicy: fieldPolicy({
    resourceKind: "field:notification_event",
    version: "default",
    rules: [
      rule({
        name: "read_public",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["user"],
      }),
      rule({
        name: "edit_super_admin",
        actions: ["edit"],
        effect: "EFFECT_ALLOW",
        roles: ["super_admin"],
      }),
    ],
  }),

  fieldDefinitions: [
    fieldDef({
      fieldName: "id",
      displayName: "ID",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "event_key",
      displayName: "Event Key",
      category: "config",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "label",
      displayName: "Label",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "description",
      displayName: "Description",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "section_id",
      displayName: "Section",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "default_type",
      displayName: "Default Type",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "cerbos_resource_kind",
      displayName: "Requires Privileges On",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "cerbos_resource_action",
      displayName: "Required Action",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "source",
      displayName: "Source",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "entity_type",
      displayName: "Entity Type",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "http_verb",
      displayName: "HTTP Verb",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "default_channels",
      displayName: "Default Channels",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "display_order",
      displayName: "Display Order",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "is_active",
      displayName: "Active",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "is_seeded",
      displayName: "Seeded",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "created_at",
      displayName: "Created At",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "updated_at",
      displayName: "Updated At",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
  ],
})

// ─── notification_section (resource) ──────────────────────────────────────

export const notificationSectionPolicy: IModulePolicy = resourcePolicy({
  resourceKind: "notification_section",
  version: "default",
  derivedRolesImports: [],

  rules: [
    rule({
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    }),
    rule({
      name: "authenticated_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
    }),
  ],

  fieldPolicy: fieldPolicy({
    resourceKind: "field:notification_section",
    version: "default",
    rules: [
      rule({
        name: "read_public",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["user"],
      }),
      rule({
        name: "edit_super_admin",
        actions: ["edit"],
        effect: "EFFECT_ALLOW",
        roles: ["super_admin"],
      }),
    ],
  }),

  fieldDefinitions: [
    fieldDef({
      fieldName: "id",
      displayName: "ID",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "key",
      displayName: "Key",
      category: "config",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "label",
      displayName: "Label",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "description",
      displayName: "Description",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "display_order",
      displayName: "Display Order",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "auto_created_for_entity",
      displayName: "Auto-Created For Entity",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "is_archived",
      displayName: "Archived",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "created_at",
      displayName: "Created At",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "updated_at",
      displayName: "Updated At",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
  ],
})
