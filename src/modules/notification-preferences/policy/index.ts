/**
 * notification-preferences — Authorization Policy Declaration
 *
 * Owns:
 *   · notification_preference         resource policy (per-event toggles)
 *   · notification_global_prefs       resource policy (cross-cutting settings)
 *   · field:notification_preference   field policy
 *   · field:notification_global_prefs field policy
 *
 * Row-level ownership: rules use `condition: R.attr.user_id == P.id` to
 * restrict access to the row owner. super_admin gets blanket access.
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

const ownerCondition = {
  match: {
    expr: "has(R.attr.user_id) && P.id == R.attr.user_id",
  },
}

// ─── notification_preference (per-event toggles) ──────────────────────────────

export const notificationPreferencePolicy: IModulePolicy = resourcePolicy({
  resourceKind: "notification_preference",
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
      name: "owner_read_write",
      actions: ["read", "list", "create", "update", "delete"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: ownerCondition,
    }),
  ],

  fieldPolicy: fieldPolicy({
    resourceKind: "field:notification_preference",
    version: "default",
    rules: [
      rule({
        name: "owner_view_all",
        actions: ["view", "edit"],
        effect: "EFFECT_ALLOW",
        roles: ["user"],
        condition: ownerCondition,
      }),
      rule({
        name: "super_admin_view_all",
        actions: ["view", "edit"],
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
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "user_id",
      displayName: "User ID",
      category: "system",
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "event_id",
      displayName: "Event ID",
      category: "system",
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "channels",
      displayName: "Channels",
      category: "config",
      sensitivity: "internal",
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
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "updated_at",
      displayName: "Updated At",
      category: "system",
      sensitivity: "internal",
      editable: false,
    }),
  ],
})

// ─── notification_global_prefs (per-user cross-cutting) ───────────────────────

export const notificationGlobalPrefsPolicy: IModulePolicy = resourcePolicy({
  resourceKind: "notification_global_prefs",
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
      name: "owner_read_write",
      actions: ["read", "list", "create", "update", "delete"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: ownerCondition,
    }),
  ],

  fieldPolicy: fieldPolicy({
    resourceKind: "field:notification_global_prefs",
    version: "default",
    rules: [
      rule({
        name: "owner_view_all",
        actions: ["view", "edit"],
        effect: "EFFECT_ALLOW",
        roles: ["user"],
        condition: ownerCondition,
      }),
      rule({
        name: "super_admin_view_all",
        actions: ["view", "edit"],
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
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "user_id",
      displayName: "User ID",
      category: "system",
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "quiet_hours",
      displayName: "Quiet Hours",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "digest",
      displayName: "Digest",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "sound",
      displayName: "Sound",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "tab_badge",
      displayName: "Tab Badge",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "density",
      displayName: "Density",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "animation",
      displayName: "Animation",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "preview_text",
      displayName: "Preview Text",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "muted_senders",
      displayName: "Muted Senders",
      category: "config",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "muted_threads",
      displayName: "Muted Threads",
      category: "config",
      sensitivity: "internal",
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
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "updated_at",
      displayName: "Updated At",
      category: "system",
      sensitivity: "internal",
      editable: false,
    }),
  ],
})
