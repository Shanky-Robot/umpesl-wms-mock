import { model } from "@medusajs/framework/utils"

/**
 * Distribution role of a Medusa `stock_location` (F4.1 §3.1).
 *
 * A warehouse buys from vendors and issues to stores; a store receives and
 * sells. Medusa's `stock_location` has no notion of that distinction, and POM
 * needs somewhere to hang replenishment configuration — so the role lives here
 * rather than mutating Medusa's model, which keeps that model upgradeable.
 */
export const LocationType = {
  WAREHOUSE: "warehouse",
  STORE: "store",
} as const

const LocationProfile = model.define("location_profile", {
  id: model.id().primaryKey(),
  /** Medusa `stock_location.id` this profile describes. */
  stock_location_id: model.text().unique().searchable(),
  location_type: model.enum(Object.values(LocationType)),
  code: model.text().unique(),
  /** For a store, the warehouse that supplies it. */
  parent_location_id: model.text().nullable(),
  /**
   * Deactivation rather than deletion (FR-2) — historical indents, GRNs and
   * movements referencing this location must stay readable.
   */
  is_active: model.boolean().default(true),
  metadata: model.json().nullable(),
})

export default LocationProfile
