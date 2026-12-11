/**
 * Cerbos policy for the per-user saved-view (inbox bookmark) table.
 *
 * Owner-only by design — saved views are private triage bookmarks, not
 * shareable team artifacts. Even super_admin can't list / mutate another
 * user's rows. Run `pnpm cerbos:seed` after any change here.
 *
 * Resource attributes:
 *   R.attr.user_id  the owner of the saved view
 *
 * Principal attributes:
 *   P.id            the calling user
 */

import {
  resourcePolicy,
  fieldPolicy,
  fieldDef,
  rule,
} from "@cortex/authz"
import type { IModulePolicy } from "@cortex/authz"

export const notificationSavedViewPolicy: IModulePolicy = resourcePolicy({
  resourceKind: "notification_saved_view",
  version: "default",
  derivedRolesImports: [],

  rules: [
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
    resourceKind: "field:notification_saved_view",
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
      fieldName: "name",
      displayName: "Name",
      category: "content",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "url_state",
      displayName: "URL state",
      category: "content",
      sensitivity: "internal",
      editable: true,
    }),
    fieldDef({
      fieldName: "display_order",
      displayName: "Display Order",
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
