/**
 * Cerbos policy for the per-user × per-notification state table.
 *
 * Owner-only by design — even super_admin can't flip another user's
 * read/archive/flag state. The data is private to the recipient and
 * surfaces nothing useful to ops.
 *
 * Resource attributes:
 *   R.attr.user_id  the owner of the state row
 *
 * Principal attributes:
 *   P.id            the calling user
 *
 * Run `pnpm cerbos:seed` after any change here to push updates.
 */

import {
  resourcePolicy,
  fieldPolicy,
  fieldDef,
  rule,
} from "@cortex/authz"
import type { IModulePolicy } from "@cortex/authz"

export const notificationUserStatePolicy: IModulePolicy = resourcePolicy({
  resourceKind: "notification_user_state",
  version: "default",
  derivedRolesImports: [],

  rules: [
    // Owner can read + write their own state row.
    rule({
      name: "owner_full_access",
      actions: ["*"],
      effect: "EFFECT_ALLOW",
      roles: ["user"],
      condition: {
        match: {
          expr: "R.attr.user_id == P.id",
        },
      },
    }),
  ],

  fieldPolicy: fieldPolicy({
    resourceKind: "field:notification_user_state",
    version: "default",
    rules: [
      rule({
        name: "read_own",
        actions: ["view"],
        effect: "EFFECT_ALLOW",
        roles: ["user"],
        condition: {
          match: {
            expr: "R.attr.user_id == P.id",
          },
        },
      }),
      rule({
        name: "edit_own",
        actions: ["edit"],
        effect: "EFFECT_ALLOW",
        roles: ["user"],
        condition: {
          match: {
            expr: "R.attr.user_id == P.id",
          },
        },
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
      fieldName: "user_id",
      displayName: "User",
      category: "system",
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "notification_id",
      displayName: "Notification",
      category: "system",
      sensitivity: "internal",
      editable: false,
    }),
    fieldDef({
      fieldName: "read_at",
      displayName: "Read At",
      category: "state",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "archived_at",
      displayName: "Archived At",
      category: "state",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "flagged_at",
      displayName: "Flagged At",
      category: "state",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "snoozed_until",
      displayName: "Snoozed Until",
      category: "state",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "metadata",
      displayName: "Metadata",
      category: "system",
      sensitivity: "internal",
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
