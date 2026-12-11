import { model } from "@medusajs/framework/utils"

/**
 * Daily consumption per item per STORE (F5.1 §3.3).
 *
 * A materialised projection of the stock ledger, rebuildable from source at any
 * time (PA-27). It exists only so a replenishment run does not have to aggregate
 * sixty days of movements per item; no decision may depend on it being the only
 * copy.
 *
 * **`location_id` is always a store, never a warehouse.** A dispatch writes two
 * ledger rows for one physical event — `indent_issue` at the warehouse and
 * `grn_receipt` at the store — so reading both would count the same demand
 * twice. Warehouse demand is derived by summing its stores' series, plus
 * warehouse-level wastage which belongs to no store (§3.3).
 */
export const DemandSource = {
  /** Units actually sold at the till. The only signal that is really demand. */
  POS_SALE: "pos_sale",
  /** What the warehouse sent. A fallback, and recorded as one. */
  GRN_DISPATCH: "grn_dispatch",
  /** What the store asked for. Knowingly poor; used only where POS is absent. */
  INDENT_REQUESTED: "indent_requested",
  /** Binned at the store. Real depletion, but not sell-through. */
  WASTAGE: "wastage",
} as const

export type DemandSourceValue =
  (typeof DemandSource)[keyof typeof DemandSource]

const ItemDailyDemand = model.define("item_daily_demand", {
  id: model.id().primaryKey(),
  inventory_item_id: model.text().searchable(),
  /** Medusa `stock_location.id` of the STORE. */
  location_id: model.text().searchable(),

  /** Day granularity, normalised to UTC midnight. */
  date: model.dateTime(),

  units: model.number().default(0),
  source: model.enum(Object.values(DemandSource)).default(DemandSource.GRN_DISPATCH),

  /**
   * The store had nothing to sell that day.
   *
   * Recorded because a stockout censors demand: the till stops counting
   * customers who wanted the item. Training on the resulting zero teaches the
   * system that demand fell, which suppresses the next order and extends the
   * outage — the single most damaging feedback loop in the system (PA-3).
   */
  was_stockout: model.boolean().default(false),

  /** Excluded from averaging. Stockout days are the main reason (FR-5). */
  excluded: model.boolean().default(false),
  exclusion_reason: model.text().nullable(),
}).indexes([
  {
    on: ["inventory_item_id", "location_id", "date"],
    unique: true,
    where: "deleted_at IS NULL",
  },
  {
    // The run loads a location's whole window in one query.
    on: ["location_id", "date"],
    where: "deleted_at IS NULL",
  },
])

export default ItemDailyDemand
