import { model } from "@medusajs/framework/utils"

/**
 * Replenishment attributes for a Medusa `inventory_item` (F5.1 §3.5).
 *
 * **Why a profile rather than columns on the item.** POM has no item table, and
 * `inventory_item` belongs to Medusa. Forking it to hang shelf life and service
 * levels off would make the framework un-upgradeable for the sake of six
 * fields. This mirrors `location_profile`, which attaches distribution meaning
 * to a `stock_location` the same way and for the same reason.
 *
 * **Every field is optional and every absence has a documented default.** An
 * item with no profile resolves to class B — balanced service level, no
 * shelf-life cap. Absent configuration must not mean absent replenishment, or
 * the engine silently stops ordering the long tail nobody got round to
 * classifying.
 */
export const StorageClass = {
  AMBIENT: "ambient",
  CHILLED: "chilled",
  FROZEN: "frozen",
  HAZARDOUS: "hazardous",
} as const

export const AbcClass = {
  /** High value or high velocity — a lost sale costs more than the cover. */
  A: "A",
  B: "B",
  /** Long tail — cover costs more than the occasional lost sale. */
  C: "C",
} as const

const ItemProfile = model.define("item_profile", {
  id: model.id().primaryKey(),
  /** Medusa `inventory_item.id` this profile describes. */
  inventory_item_id: model.text().unique().searchable(),

  /**
   * Perishables differ in PARAMETERS, not in code path (PA-14): a tight service
   * level and a shelf-life cap, not a second engine. A second path would double
   * the surface to test for no behavioural gain.
   */
  is_perishable: model.boolean().default(false),
  shelf_life_days: model.number().nullable(),
  /**
   * Shelf life that must REMAIN on arrival for the goods to be worth accepting.
   * Without it the cap assumes a full-life delivery, which no vendor provides.
   */
  min_residual_shelf_life_days: model.number().nullable(),

  /** Drives the warehouse capacity cap, which is per storage class. */
  storage_class: model
    .enum(Object.values(StorageClass))
    .default(StorageClass.AMBIENT),

  /**
   * Overrides the class default, in WHOLE PERCENTAGE POINTS — 95 means 95%.
   *
   * The unit is in the name because `model.number()` maps to an integer column:
   * a probability of 0.95 would have truncated to 0 and silently produced a
   * z-score of roughly zero, meaning no safety stock at all. The same unit trap
   * as `lead_time_variance_days` (spec G-2), caught the same way.
   */
  service_level_percent: model.number().nullable(),

  /** Null resolves to B — see the class note above. */
  abc_class: model.enum(Object.values(AbcClass)).nullable(),

  metadata: model.json().nullable(),
})

export default ItemProfile
