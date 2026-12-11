import { model } from "@medusajs/framework/utils"

export const SavedViewPermissionTargetType = {
  USER: "user",
  ROLE: "role",
} as const

export const SavedViewPermissionLevel = {
  VIEW: "view",
  EDIT: "edit",
} as const

const SavedViewPermission = model.define("saved_view_permission", {
  id: model.id().primaryKey(),

  // Parent view (FK enforced in migration)
  saved_view_id: model.text(),

  // Target
  target_type: model.enum(Object.values(SavedViewPermissionTargetType)),
  target_id: model.text(),

  // Cached display name (e.g., user email or role name) so the share dialog
  // can render a list without an extra UAM round-trip per row.
  target_name: model.text().nullable(),

  // Permission level
  level: model
    .enum(Object.values(SavedViewPermissionLevel))
    .default(SavedViewPermissionLevel.VIEW),
})

export default SavedViewPermission
