import { model } from "@medusajs/framework/utils"

/**
 * Which locations a user may act on (F4.1 §3.7). Backs store scoping (SC-1).
 *
 * **Why POM owns this and not UAM.** UAM's `user_attribute` is the natural home
 * — it already supplies principal attributes (`department`, `seniority_level`)
 * that POM's existing derived roles consume. But `getUserAttributes()` returns a
 * fixed shape and does not spread its `metadata` column, so a location stored
 * there would never reach Cerbos without changing the `@cortex/uam` package,
 * i.e. a publish-and-repin cycle across two repositories.
 *
 * Holding it here keeps the change to cortex-base alone; the authorization
 * middleware passes these to Cerbos as `P.attr.scopes.location`
 * (`getUserScopes`) so the policy sees them identically. Promotion into UAM later is a contained migration.
 */
const UserLocation = model.define("user_location", {
  id: model.id().primaryKey(),
  user_id: model.text().searchable(),
  /** Medusa `stock_location.id`. */
  stock_location_id: model.text().searchable(),
  /** Pre-selected location in the UI when a user has several. */
  is_default: model.boolean().default(false),
}).indexes([
  {
    on: ["user_id", "stock_location_id"],
    unique: true,
    where: "deleted_at IS NULL",
  },
  {
    // Read on every authorization check that scopes by location, so it must not
    // be a sequential scan.
    on: ["user_id"],
    where: "deleted_at IS NULL",
  },
])

export default UserLocation
