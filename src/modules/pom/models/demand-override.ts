import { model } from "@medusajs/framework/utils"

/**
 * Promotion, seasonal or event uplift on forecast demand (F5.1 §3.4, PA-5).
 *
 * **Applies to the PROJECTION only, never to the historical window.** A past
 * promotion inflates history; averaging it in would raise the baseline for every
 * subsequent week and quietly over-order for months. The historical side handles
 * a promotion by EXCLUDING those days (`item_daily_demand.excluded`), and this
 * table handles the forward side.
 *
 * The two are deliberately separate mechanisms because they answer different
 * questions: "was this period representative?" and "will the next period differ?"
 */
const DemandOverride = model.define("demand_override", {
  id: model.id().primaryKey(),
  inventory_item_id: model.text().searchable(),

  /**
   * `{ location_ids: string[] }`, or null for every location the item is
   * stocked at — a national promotion — rather than none.
   */
  location_scope: model.json().nullable(),

  date_from: model.dateTime(),
  date_to: model.dateTime(),

  /**
   * Multiplier on the baseline, e.g. 2.5 for "expect two and a half times
   * normal". Held in basis points (250 = 2.5×) because the column is an
   * integer: a decimal multiplier would truncate to 2 and silently under-order
   * by 20% — the same unit trap as `service_level_percent`.
   */
  multiplier_bps: model.number().nullable(),

  /** Flat uplift in units per day, for events sized in absolute terms. */
  absolute_delta: model.number().nullable(),

  /** Required. An override nobody can explain later is an unexplained order. */
  reason: model.text(),
  created_by: model.text(),
}).indexes([
  {
    // The projection asks "what overrides touch this item in this window?"
    on: ["inventory_item_id", "date_from", "date_to"],
    where: "deleted_at IS NULL",
  },
])

export default DemandOverride
