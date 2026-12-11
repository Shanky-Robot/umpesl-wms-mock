/**
 * notification-config — Authorization Policy Declaration
 *
 * Owns:
 *   · notification_config        resource policy
 *   · field:notification_config  field policy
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

// ─── notification_config (resource) ───────────────────────────────────────────

export const notificationConfigPolicy: IModulePolicy = resourcePolicy({
  resourceKind: "notification_config",
  version: "default",
  derivedRolesImports: [],

  rules: [
    // Super admin: full access
    rule({
      name: "super_admin_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["super_admin"],
    }),

    // Any authenticated user: read only — needed so the user-prefs UI can
    // surface lock state and inactive events.
    rule({
      name: "authenticated_read",
      actions: ["read", "list"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
    }),

    // Dynamic: users with explicit notification_config write permissions
    // (granted via UAM custom_permissions) may update.
    rule({
      name: "dynamic_update",
      actions: ["update"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr:
            "has(P.attr.custom_permissions) && " +
            "has(P.attr.custom_permissions.notification_config) && " +
            "P.attr.custom_permissions.notification_config.update == true",
        },
      },
    }),
  ],

  fieldPolicy: fieldPolicy({
    resourceKind: "field:notification_config",
    version: "default",
    rules: [
      // Read all fields — config is metadata, not sensitive data
      rule({
        name: "read_public",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["user"],
      }),
      // Edit restricted to super_admin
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
      fieldName: "event_id",
      displayName: "Event ID",
      category: "system",
      sensitivity: "public",
      editable: false,
    }),
    fieldDef({
      fieldName: "active",
      displayName: "Active",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "locked_channels",
      displayName: "Locked Channels",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "audience_roles",
      displayName: "Audience Roles",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "rate_limits",
      displayName: "Rate Limits",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "email_template_overrides",
      displayName: "Email Template Overrides",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    // F2.1 — channels the org admin offers to users for this event.
    // Channel toggles users see in their prefs are filtered to this set.
    fieldDef({
      fieldName: "available_channels",
      displayName: "Available Channels",
      category: "config",
      sensitivity: "public",
      editable: true,
    }),
    fieldDef({
      fieldName: "metadata",
      displayName: "Metadata",
      category: "system",
      sensitivity: "internal",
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
