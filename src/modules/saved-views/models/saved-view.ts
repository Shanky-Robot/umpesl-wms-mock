import { model } from "@medusajs/framework/utils"

export const SavedViewVisibility = {
  PRIVATE: "private",
  SHARED: "shared",
} as const

const SavedView = model.define("saved_view", {
  id: model.id().primaryKey(),

  // Identification
  resource_key: model.text(),
  name: model.text(),

  // Ownership
  owner_id: model.text(),

  // Visibility
  visibility: model
    .enum(Object.values(SavedViewVisibility))
    .default(SavedViewVisibility.PRIVATE),

  // Grid state
  filter_model: model.json().default({} as Record<string, unknown>),
  sort_model: model.json().default([] as unknown as Record<string, unknown>),

  // UI flags
  is_pinned: model.boolean().default(false),
})

export default SavedView
