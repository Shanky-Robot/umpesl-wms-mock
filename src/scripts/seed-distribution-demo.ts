/**
 * Demo seed for the F4.1 distribution foundation (FR-31, FR-32).
 *
 * Builds one warehouse, three stores, eight items across three vendors, and
 * sixty days of movement history — enough for consumption rates to compute and
 * for the reorder engine to produce every one of its four statuses.
 *
 * Run with:  npx medusa exec ./src/scripts/seed-distribution-demo.ts
 * Undo with: npx medusa exec ./src/scripts/purge-distribution-demo.ts
 *
 * **Everything it writes is marked** (FR-32): movements carry `reason = "SEED"`
 * and masters carry `metadata.seeded = true`. That makes "is this real demand?"
 * a query rather than a matter of memory. An unmarked seed would silently
 * poison the first forecast trained on this ledger — which is the whole reason
 * the ledger exists.
 *
 * Deterministic: the pseudo-random variation runs off a fixed seed, so two runs
 * on the same day produce the same history and a demo can be rehearsed.
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { POM_MODULE } from "../modules/pom"
import { IndentStatus } from "../modules/pom/models/indent"
import { GrnStatus } from "../modules/pom/models/grn"
import { LocationType } from "../modules/pom/models/location-profile"
import { PurchaseOrderStatus } from "../modules/pom/models/purchase-order"
import { DemandService } from "../modules/pom/demand-service"
import { executeReplenishmentRun } from "../modules/pom/replenishment-run-service"
import rebuildDemandProjection from "./rebuild-demand-projection"
import { MovementType } from "../modules/pom/models/stock-movement"
import {
  evaluateReorder,
  summariseConsumption,
} from "../modules/pom/reorder-engine"
import type { ConsumingMovement } from "../modules/pom/types"

/** Written on every seeded movement, and the handle the purge script deletes by. */
const SEED_REASON = "SEED"
const SEED_MARKER = { seeded: true }
const SEED_ACTOR = "seed"
const WAREHOUSE_CODE = "SEED-WH-01"
/**
 * Three months, because that is what the manual PO trigger averages over
 * (`MANUAL_RUN_HISTORY_DAYS`). A seed shorter than the window would leave the
 * engine averaging partly over days that do not exist, quietly understating
 * every rate.
 */
const HISTORY_DAYS = 90

/**
 * Retail does not sell evenly across the week, and an engine fed a flat line
 * produces a standard deviation near zero — which collapses safety stock to
 * nothing and makes the whole calculation look trivially confident.
 *
 * Sunday through Saturday. Weekends carry the week's grocery shop.
 */
const WEEKDAY_FACTOR = [1.35, 0.8, 0.85, 0.9, 0.95, 1.15, 1.4]

/**
 * Days of warehouse cover each item should be left holding at the end.
 *
 * **The opening receipt is derived from this, not the other way round.** Fixing
 * an opening figure and letting three months of demand decide where it lands
 * gives no control over the finish, and the finish is the only part anyone
 * sees: too much and every item reads `not_required` so the engine looks
 * inert, too little and everything is screaming so it looks broken.
 *
 * The reorder point sits near `(lead time + cover) x daily demand`, so an item
 * left below its lead time triggers and one left well above does not. The
 * spread here is chosen to produce both, plus a couple in between.
 */
const ENDING_COVER_DAYS: Record<string, number> = {
  /*
   * Tuned so exactly ONE item is overdue on the demo date.
   *
   * These figures decide how much stock each item is left holding, which
   * decides how far it sits from its reorder point, which decides whether the
   * recommended order date lands before or after today. An earlier set left
   * FOUR items overdue at once — every actionable row shouting equally, so
   * nothing stood out and the screen read as a backlog rather than a system
   * keeping pace.
   *
   * Lay's is the deliberate exception: fast-moving, three days of cover, and
   * already past its reorder point. It is the row the demo points at.
   *
   * **Two different things are being tuned at once, and they pull apart.**
   *
   * Whether a row APPEARS is `shouldOrder`: position <= reorder point. The
   * screen shows only `ok` and `exception`, so an item above its trigger
   * vanishes rather than appearing with a later date.
   *
   * When it says to ORDER BY is `depletion - (lead + transit)` — driven by
   * when the stock runs out, not by the trigger. So an item can be actionable
   * AND due next week, which is what makes a varied list possible: order-by is
   * roughly `today + cover - lead`.
   *
   * Cover therefore has to land in a band: low enough to stay under the
   * trigger, high enough to push depletion out. A long lead time widens that
   * band, which is why Dove and Lifebuoy tolerate large values.
   *
   * Lay's is the deliberate exception — short cover, short lead, already
   * overdue. It is the one row the demo points at.
   *
   * **Two levers that look promising and are not.** Raising an item's LEAD
   * TIME does not delay its order-by date: it lifts the reorder point by the
   * same amount, and the two cancel. Raising the seeded SAFETY STOCK does
   * nothing either — the engine computes safety as `z * sigma_p` from demand
   * variability and the service level, so the configured figure never reaches
   * the calculation. Both were tried.
   *
   * The room available for a later order-by is therefore fixed by the item's
   * own demand profile, and for short-lead fast movers like the milk there is
   * none: depletion and trigger nearly coincide.
   */
  "LAYS-CLASSIC-52G": 2,
  "AMUL-BUTTER-500G": 20,
  "AMUL-MILK-1L": 3,
  "FORTUNE-OIL-5L": 9,
  "LIFEBUOY-SOAP-125G": 21,
  "DOVE-SHAMPOO-180ML": 21,
  "SURF-EXCEL-1KG": 25,
  "MDH-GARAM-MASALA-100G": 12,
}

/** Anything not named above keeps a comfortable buffer and stays quiet. */
const DEFAULT_ENDING_COVER_DAYS = 30
const MS_PER_DAY = 86_400_000

/**
 * Deterministic PRNG (mulberry32). `Math.random` would make each run produce a
 * different history, so a demo could not be rehearsed and a failure could not
 * be reproduced.
 */
function makeRandom(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

interface SeedItem {
  key: string
  title: string
  /** Mean units sold per store per day. 0 means the item has no history. */
  dailyDemand: number
  /** Days between sales; 1 is a daily mover, 7 a weekly one. */
  cadenceDays: number
  vendorIndex: number | null
  orderMultiple: number
  minOrderQuantity: number
  /** Item-level lead time; null falls back to the vendor default (FR-6). */
  leadTimeDays: number | null
  perishable: boolean
  openingStock: number
  maxQuantity: number
  safetyStock: number
  /**
   * The packaging ladder, base unit first. Factors are relative to the base.
   *
   * `rate` omitted on a tier means it DERIVES from tier 1 — which is a state
   * worth seeding deliberately, not an oversight: the demo needs at least one
   * tier showing `≡ derived` beside others showing `✎ set manually`.
   *
   * Omit `packaging` entirely to leave an item unconfigured, so the "Set up
   * packaging" path has something to point at.
   */
  packaging?: {
    tiers: { code: string; factor: number; rate?: string }[]
  }
}

/**
 * The catalogue is chosen so the suggestions endpoint returns every status it
 * can: two fast movers that will trigger, slow movers that will not, an item
 * nobody sells (`no_demand`), one with no vendor mapping (`no_vendor`) and one
 * with no history at all (`insufficient_history`).
 */
const ITEMS: SeedItem[] = [
  {
    // Fast mover, reliable vendor. The demo's main character: three tiers, a
    // real case discount, and an order multiple that equals its case size.
    key: "LAYS-CLASSIC-52G",
    title: "Lay's Classic Salted 52g",
    dailyDemand: 12,
    cadenceDays: 1,
    vendorIndex: 0,
    orderMultiple: 24,
    minOrderQuantity: 24,
    leadTimeDays: 3,
    perishable: false,
    openingStock: 4000,
    maxQuantity: 5000,
    safetyStock: 400,
    packaging: {
      tiers: [
        { code: "PACKET", factor: 1, rate: "20" },
        { code: "CASE", factor: 24, rate: "456" },
        { code: "CARTON", factor: 144, rate: "2592" },
      ],
    },
  },
  {
    // The fastest mover and the only perishable — short lead time, tight cover.
    key: "AMUL-MILK-1L",
    title: "Amul Taaza Milk 1L",
    dailyDemand: 40,
    cadenceDays: 1,
    vendorIndex: 1,
    orderMultiple: 12,
    minOrderQuantity: 48,
    leadTimeDays: 1,
    perishable: true,
    openingStock: 9000,
    maxQuantity: 12000,
    safetyStock: 1000,
    packaging: {
      tiers: [
        { code: "POUCH", factor: 1, rate: "28" },
        { code: "CRATE", factor: 12, rate: "324" },
      ],
    },
  },
  {
    /*
     * Chilled, perishable, and slower-moving than the milk.
     *
     * Earns its place by exercising the ledger rather than the planner: a
     * perishable on a two-day cadence produces sales adjustments AND wastage
     * write-offs against the same item, alongside its dispatch movements. Milk
     * is the only other perishable and it moves daily, so nothing in the seed
     * previously showed a slower line accumulating shelf losses.
     *
     * Three tiers with the middle one derived, so the ladder shows both a rate
     * someone set and a rate the system computed.
     */
    key: "AMUL-BUTTER-500G",
    title: "Amul Butter 500g",
    dailyDemand: 12,
    cadenceDays: 2,
    vendorIndex: 1,
    orderMultiple: 10,
    minOrderQuantity: 40,
    leadTimeDays: 2,
    perishable: true,
    openingStock: 1800,
    maxQuantity: 2400,
    safetyStock: 220,
    packaging: {
      tiers: [
        { code: "TUB", factor: 1, rate: "62" },
        // No rate: derives to 10 x 62. The demo needs a tier showing
        // `= derived` beside others that were set by hand.
        { code: "PACK", factor: 10 },
        { code: "CASE", factor: 40, rate: "2380" },
      ],
    },
  },
  {
    // Mid-range, and the highest unit value — makes the pack discount visible
    // in rupees rather than paise.
    key: "FORTUNE-OIL-5L",
    title: "Fortune Sunflower Oil 5L",
    dailyDemand: 6,
    cadenceDays: 1,
    vendorIndex: 0,
    orderMultiple: 6,
    minOrderQuantity: 12,
    leadTimeDays: null,
    perishable: false,
    openingStock: 2200,
    maxQuantity: 3000,
    safetyStock: 200,
    packaging: {
      tiers: [
        { code: "CAN", factor: 1, rate: "650" },
        { code: "CASE", factor: 6, rate: "3780" },
      ],
    },
  },
  {
    // Four tiers — the deepest ladder, and the one that shows a remainder
    // splitting across more than two lines.
    key: "LIFEBUOY-SOAP-125G",
    title: "Lifebuoy Total 10 Soap 125g",
    dailyDemand: 5,
    cadenceDays: 2,
    vendorIndex: 2,
    orderMultiple: 1,
    minOrderQuantity: 100,
    leadTimeDays: null,
    perishable: false,
    openingStock: 1800,
    maxQuantity: 2400,
    safetyStock: 250,
    packaging: {
      tiers: [
        { code: "BAR", factor: 1, rate: "35" },
        { code: "PACK", factor: 4, rate: "132" },
        { code: "CASE", factor: 48, rate: "1536" },
      ],
    },
  },
  {
    key: "DOVE-SHAMPOO-180ML",
    title: "Dove Daily Shine Shampoo 180ml",
    dailyDemand: 2,
    cadenceDays: 3,
    vendorIndex: 2,
    orderMultiple: 1,
    minOrderQuantity: 24,
    leadTimeDays: null,
    perishable: false,
    openingStock: 600,
    maxQuantity: 900,
    safetyStock: 90,
    packaging: {
      tiers: [
        { code: "BOTTLE", factor: 1, rate: "180" },
        { code: "CASE", factor: 12, rate: "2040" },
      ],
    },
  },
  {
    // Slowest sourced mover. Tier 2 is deliberately LEFT UNPRICED so the demo
    // has a live example of derive-by-default beside real overrides.
    key: "SURF-EXCEL-1KG",
    title: "Surf Excel Easy Wash 1kg",
    dailyDemand: 1,
    cadenceDays: 5,
    vendorIndex: 1,
    orderMultiple: 1,
    minOrderQuantity: 20,
    leadTimeDays: null,
    perishable: false,
    openingStock: 400,
    maxQuantity: 600,
    safetyStock: 60,
    packaging: {
      tiers: [
        { code: "PACK", factor: 1, rate: "140" },
        { code: "CASE", factor: 9 },
      ],
    },
  },
  {
    // No vendor mapping — the engine reports `no_vendor` and can do nothing.
    // Still packed, so the Sourcing tab's empty state has a real subject.
    key: "MDH-GARAM-MASALA-100G",
    title: "MDH Garam Masala 100g",
    dailyDemand: 4,
    cadenceDays: 2,
    vendorIndex: null,
    orderMultiple: 1,
    minOrderQuantity: 1,
    leadTimeDays: null,
    perishable: false,
    openingStock: 900,
    maxQuantity: 1200,
    safetyStock: 120,
    packaging: {
      tiers: [
        { code: "BOX", factor: 1, rate: "85" },
        { code: "CASE", factor: 20, rate: "1600" },
      ],
    },
  },
  {
    // Discontinued: sells nothing, so the engine reports `no_demand`.
    // Deliberately UNPACKAGED — the "Set up packaging" path needs a subject.
    key: "PEPSI-DIET-300ML",
    title: "Diet Pepsi 300ml (discontinued)",
    dailyDemand: 0,
    cadenceDays: 1,
    vendorIndex: 2,
    orderMultiple: 1,
    minOrderQuantity: 1,
    leadTimeDays: null,
    perishable: false,
    openingStock: 150,
    maxQuantity: 200,
    safetyStock: 0,
  },
  {
    // Newly listed: no history, so the engine reports `insufficient_history`.
    key: "TATA-TEA-GOLD-500G",
    title: "Tata Tea Gold 500g (newly listed)",
    dailyDemand: 0,
    cadenceDays: 1,
    vendorIndex: 0,
    orderMultiple: 10,
    minOrderQuantity: 10,
    leadTimeDays: null,
    perishable: false,
    openingStock: 0,
    maxQuantity: 500,
    safetyStock: 50,
    packaging: {
      tiers: [
        { code: "PACK", factor: 1, rate: "250" },
        { code: "CASE", factor: 10, rate: "2400" },
      ],
    },
  },
]

/**
 * Suppliers, with the terms the replenishment engine actually reads.
 *
 * **The spread across these three is the point.** One is proven and reliable,
 * one delivers fast but has only been measured a handful of times, one is slow
 * with a wide spread — so the safety-stock calculation produces visibly
 * different answers rather than three variations of the same number.
 *
 * `orderCalendar` is what gives `R` a real value; without it every suggestion
 * reports `order_calendar_assumed` and the recommended order date collapses
 * onto the latest safe date.
 */
const VENDORS = [
  {
    code: "SEED-V-METRO",
    name: "Metro Foods Distribution",
    leadTimeDays: 7,
    /** Well measured and steady — the reference case. */
    leadTimeStdDevDays: 1,
    observationCount: 18,
    orderCalendar: ["mon", "thu"],
    minOrderValue: 25_000,
  },
  {
    code: "SEED-V-DAIRY",
    name: "Dairy Direct",
    leadTimeDays: 2,
    /** Fast, and measured often enough to trust. */
    leadTimeStdDevDays: 1,
    observationCount: 42,
    orderCalendar: ["mon", "tue", "wed", "thu", "fri", "sat"],
    minOrderValue: 5_000,
  },
  {
    code: "SEED-V-HOUSEHOLD",
    name: "Household Supplies Co",
    leadTimeDays: 14,
    /** Slow AND erratic. Drives a visibly larger buffer. */
    leadTimeStdDevDays: 4,
    observationCount: 9,
    orderCalendar: ["wed"],
    minOrderValue: 15_000,
  },
]

/**
 * Second sources, so the selection ladder has something to decide.
 *
 * With one mapping per item the ladder always reports "the only eligible
 * vendor" — true, and it demonstrates nothing. These alternates are cheaper
 * than the preferred supplier on purpose: the engine should still choose the
 * preferred one, at step 1, before price is ever compared. That is the rung
 * that most surprises people, so it is the one worth being able to show.
 */
const ALTERNATE_SOURCES: {
  itemKey: string
  vendorIndex: number
  priceFactor: number
  leadTimeDays: number
}[] = [
  { itemKey: "LAYS-CLASSIC-52G", vendorIndex: 2, priceFactor: 0.92, leadTimeDays: 12 },
  { itemKey: "FORTUNE-OIL-5L", vendorIndex: 1, priceFactor: 0.95, leadTimeDays: 4 },
  { itemKey: "LIFEBUOY-SOAP-125G", vendorIndex: 0, priceFactor: 0.88, leadTimeDays: 9 },
]

/**
 * Replenishment attributes per item, so the engine is not running every line
 * on class-B defaults.
 *
 * A real catalogue is not uniform: fast movers earn a tighter service level
 * because a stockout costs more than the cover, and the long tail earns a
 * looser one for the same reason in reverse.
 */
const ITEM_PROFILES: Record<
  string,
  {
    abcClass: "A" | "B" | "C"
    serviceLevelPercent: number
    storageClass: "ambient" | "chilled" | "frozen"
    shelfLifeDays?: number
    minResidualShelfLifeDays?: number
    casePackSize?: number
  }
> = {
  "LAYS-CLASSIC-52G": { abcClass: "A", serviceLevelPercent: 98, storageClass: "ambient", casePackSize: 48 },
  "AMUL-MILK-1L": {
    abcClass: "A",
    serviceLevelPercent: 98,
    storageClass: "chilled",
    shelfLifeDays: 12,
    minResidualShelfLifeDays: 8,
    casePackSize: 24,
  },
  "FORTUNE-OIL-5L": { abcClass: "B", serviceLevelPercent: 95, storageClass: "ambient", casePackSize: 12 },
  "LIFEBUOY-SOAP-125G": { abcClass: "C", serviceLevelPercent: 90, storageClass: "ambient", casePackSize: 72 },
  "DOVE-SHAMPOO-180ML": { abcClass: "C", serviceLevelPercent: 90, storageClass: "ambient" },
  "SURF-EXCEL-1KG": { abcClass: "C", serviceLevelPercent: 90, storageClass: "ambient" },
  "MDH-GARAM-MASALA-100G": {
    abcClass: "B",
    serviceLevelPercent: 95,
    storageClass: "ambient",
    shelfLifeDays: 180,
    minResidualShelfLifeDays: 120,
  },
  "PEPSI-DIET-300ML": { abcClass: "C", serviceLevelPercent: 90, storageClass: "ambient" },
  "TATA-TEA-GOLD-500G": {
    abcClass: "B",
    serviceLevelPercent: 95,
    storageClass: "ambient",
    shelfLifeDays: 365,
    minResidualShelfLifeDays: 270,
    casePackSize: 20,
  },
}

const STORES = [
  { code: "SEED-ST-01", name: "SEED Store — North" },
  { code: "SEED-ST-02", name: "SEED Store — South" },
  { code: "SEED-ST-03", name: "SEED Store — East" },
]

/** One row destined for `stock_movement`. */
interface PlannedMovement {
  inventory_item_id: string
  location_id: string
  quantity: number
  movement_type: string
  occurred_at: Date
  reason: string
  created_by: string
  /**
   * Which dispatch this movement belongs to, before that dispatch has an id.
   *
   * A warehouse-to-store delivery is ONE event recorded as two movements — an
   * issue at the warehouse and a receipt at the store. This key groups them so
   * a real indent and GRN can be built per dispatch afterwards, and their ids
   * stamped back onto these rows.
   *
   * Absent on adjustments and wastage, which genuinely have no document: a
   * sale or a shelf write-off is recorded directly. Giving those a dispatch
   * note would make the data LESS realistic, not more.
   */
  dispatch_key?: string
  reference_type?: string | null
  reference_id?: string | null
}

/**
 * One warehouse-to-store delivery, gathered from the movements it caused.
 *
 * Built from the planned ledger rather than alongside it, so the documents can
 * never claim a quantity the ledger does not show.
 */
interface PlannedDispatch {
  key: string
  store_location_id: string
  warehouse_location_id: string
  occurred_at: Date
  lines: { inventory_item_id: string; quantity: number }[]
}

export default async function seedDistributionDemo(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  const pom = registry.resolve(POM_MODULE)
  const stockLocation = registry.resolve(Modules.STOCK_LOCATION)
  const inventory = registry.resolve(Modules.INVENTORY)

  const [existing] = await pom.listLocationProfiles({ code: WAREHOUSE_CODE })
  if (existing) {
    console.log(
      `\n${WAREHOUSE_CODE} already exists — the demo data is already seeded.\n` +
        "Run purge-distribution-demo.ts first if you want to rebuild it.\n"
    )
    return
  }

  const random = makeRandom(20260807)
  const today = new Date()
  today.setUTCHours(12, 0, 0, 0)

  console.log("\n── Vendors ──────────────────────────────────────────────────")

  const vendorIds: string[] = []
  for (const vendor of VENDORS) {
    const created = await pom.createVendors({
      vendor_code: vendor.code,
      name: vendor.name,
      legal_name: `${vendor.name} Pvt Ltd`,
      primary_contact_name: "Demo Contact",
      primary_contact_email: `${vendor.code.toLowerCase()}@example.test`,
      primary_contact_phone: "9000000000",
      address_line_1: "1 Supply Road",
      city: "Chennai",
      state: "Tamil Nadu",
      postal_code: "600001",
      lead_time_days: vendor.leadTimeDays,
      // Measured performance and commercial terms. Without these the engine
      // reports `lead_time_unproven` and `order_calendar_assumed` on every
      // single line — accurate, but it means the demo never shows what the
      // calculation does when it actually trusts its inputs.
      lead_time_stddev_days: vendor.leadTimeStdDevDays,
      lead_time_observation_count: vendor.observationCount,
      // `model.json()` generates `Record<string, unknown>`, which an array does
      // not satisfy — but jsonb stores one perfectly well and the engine reads
      // it back as `Weekday[]`. The cast is a type-system artifact, not a
      // looser contract.
      order_calendar: vendor.orderCalendar as unknown as Record<
        string,
        unknown
      >,
      min_order_value: vendor.minOrderValue,
      // Active, not `pending_approval`. An unapproved supplier being orderable
      // is a separate question; leaving the seed in that state would make the
      // engine's behaviour depend on an open decision.
      status: "active",
      metadata: SEED_MARKER,
    })
    const record = Array.isArray(created) ? created[0] : created
    vendorIds.push(record.id)
    console.log(`  ${vendor.name} — ${vendor.leadTimeDays} day lead time`)
  }

  console.log("\n── Locations ────────────────────────────────────────────────")

  const warehouse = await stockLocation.createStockLocations({
    name: "SEED Central Warehouse",
  })
  await pom.createLocationProfiles({
    stock_location_id: warehouse.id,
    location_type: LocationType.WAREHOUSE,
    code: WAREHOUSE_CODE,
    metadata: SEED_MARKER,
  })
  console.log(`  warehouse ${WAREHOUSE_CODE} (${warehouse.id})`)

  const storeIds: string[] = []
  for (const store of STORES) {
    const location = await stockLocation.createStockLocations({
      name: store.name,
    })
    await pom.createLocationProfiles({
      stock_location_id: location.id,
      location_type: LocationType.STORE,
      code: store.code,
      // The warehouse that supplies this store — what makes the indent flow
      // navigable without asking the user to pick a source.
      parent_location_id: warehouse.id,
      metadata: SEED_MARKER,
    })
    storeIds.push(location.id)
    console.log(`  store ${store.code} (${location.id})`)
  }

  console.log("\n── Items and sourcing ───────────────────────────────────────")

  /**
   * Retire seeded items the catalogue no longer lists.
   *
   * The purge deliberately leaves `inventory_item` rows alone, which is right
   * while SKUs are stable — they are Medusa-owned and may be linked elsewhere.
   * It is wrong the moment the catalogue is re-skinned: every renamed SKU
   * leaves its predecessor behind, and the Items list ends up showing both.
   *
   * Scoped to rows this script wrote (`metadata.seeded`) whose SKU is not in
   * the current `ITEMS`, so nothing a person created by hand is touched.
   */
  const currentKeys = new Set(ITEMS.map((item) => item.key))
  const seededItems = await inventory.listInventoryItems({})
  const stale = seededItems.filter(
    (row: { sku?: string | null; metadata?: Record<string, unknown> | null }) =>
      row.metadata?.seeded === true && row.sku && !currentKeys.has(row.sku)
  )
  if (stale.length > 0) {
    const staleIds = stale.map((row: { id: string }) => row.id)
    // Ladders first: they reference the item, and a rung pointing at a deleted
    // item is exactly the orphan class this codebase has already been bitten by.
    const staleRungs = await pom.listProductPackagings({
      inventory_item_id: staleIds,
    })
    if (staleRungs.length > 0) {
      const rungIds = staleRungs.map((rung: { id: string }) => rung.id)
      const stalePrices = await pom.listProductPackagingPrices({
        product_packaging_id: rungIds,
      })
      if (stalePrices.length > 0) {
        await pom.deleteProductPackagingPrices(
          stalePrices.map((price: { id: string }) => price.id)
        )
      }
      await pom.deleteProductPackagings(rungIds)
    }
    await inventory.deleteInventoryItems(staleIds)
    console.log(
      `  retired ${stale.length} item(s) from a previous catalogue: ${stale
        .map((row: { sku?: string | null }) => row.sku)
        .join(", ")}`
    )
  }

  // The purge deliberately leaves `inventory_item` rows in place — they are
  // Medusa-owned and may be linked to products created elsewhere — so a reseed
  // has to adopt any that already exist rather than collide on the unique SKU.
  const existingItems = await inventory.listInventoryItems({
    sku: ITEMS.map((item) => item.key),
  })
  const adopted = new Map<string, string>(
    existingItems.map((item) => [String(item.sku), item.id])
  )

  const itemIds = new Map<string, string>()
  for (const item of ITEMS) {
    const existingId = adopted.get(item.key)
    const created = existingId
      ? { id: existingId }
      : await inventory.createInventoryItems({
          sku: item.key,
          title: item.title,
          metadata: SEED_MARKER,
        })
    itemIds.set(item.key, created.id)

    const profile = ITEM_PROFILES[item.key]
    /**
     * What the vendor charges, derived from what the item sells for.
     *
     * This was a random ₹100–900, which was harmless while items were generic
     * and nothing else priced them. With a packaging ladder in place it is
     * actively wrong: a demo that shows Lay's costing ₹441 a packet and selling
     * for ₹20 invites the one question nobody wants on screen.
     *
     * 75% of the tier-1 rate gives a plain 33% markup — a margin an FMCG
     * distributor recognises, and one a viewer can check in their head.
     */
    const tierOne = item.packaging?.tiers.find((tier) => tier.factor === 1)
    const basePrice = tierOne?.rate
      ? Math.round(Number(tierOne.rate) * 0.75)
      : 100 + Math.floor(random() * 900)

    if (item.vendorIndex !== null) {
      await pom.upsertVendorItem({
        vendor_id: vendorIds[item.vendorIndex],
        inventory_item_id: created.id,
        vendor_sku: `V-${item.key}`,
        unit_price: basePrice,
        lead_time_days: item.leadTimeDays,
        min_order_quantity: item.minOrderQuantity,
        order_multiple: item.orderMultiple,
        // Without a case pack, half of step 4 of the constraint pipeline never
        // runs and the rounding shown in a justification is only ever partial.
        case_pack_size: profile?.casePackSize ?? null,
        is_preferred: true,
        is_active: true,
        metadata: SEED_MARKER,
      })

      // A cheaper alternate, where one is defined. It should LOSE to the
      // preferred flag at step 1 — which is the rung worth demonstrating.
      const alternate = ALTERNATE_SOURCES.find((a) => a.itemKey === item.key)
      if (alternate) {
        await pom.upsertVendorItem({
          vendor_id: vendorIds[alternate.vendorIndex],
          inventory_item_id: created.id,
          vendor_sku: `ALT-${item.key}`,
          unit_price: Math.round(basePrice * alternate.priceFactor),
          lead_time_days: alternate.leadTimeDays,
          min_order_quantity: item.minOrderQuantity,
          order_multiple: item.orderMultiple,
          case_pack_size: profile?.casePackSize ?? null,
          is_preferred: false,
          is_active: true,
          metadata: SEED_MARKER,
        })
      }
    }

    // Replenishment attributes. An item with no profile falls back to class B
    // and a 95% service level — correct, but it means the ABC distinction the
    // catalogue screen exposes has nothing behind it.
    if (profile) {
      const attributes = {
        is_perishable: profile.shelfLifeDays != null,
        shelf_life_days: profile.shelfLifeDays ?? null,
        min_residual_shelf_life_days: profile.minResidualShelfLifeDays ?? null,
        storage_class: profile.storageClass,
        service_level_percent: profile.serviceLevelPercent,
        abc_class: profile.abcClass,
        metadata: SEED_MARKER,
      }

      // `inventory_item_id` is UNIQUE, and a profile may already exist from an
      // earlier run or from someone editing the item by hand. Replacing rather
      // than inserting keeps the seed re-runnable — a seed that only works on
      // an empty database is a seed nobody dares run twice.
      const [existing] = await pom.listItemProfiles({
        inventory_item_id: created.id,
      })

      if (existing) {
        await pom.updateItemProfiles({
          selector: { id: existing.id as string },
          data: attributes,
        })
      } else {
        await pom.createItemProfiles({
          inventory_item_id: created.id,
          ...attributes,
        })
      }
    }

    console.log(
      `  ${item.key.padEnd(14)} ${
        item.vendorIndex === null ? "UNSOURCED" : VENDORS[item.vendorIndex].name
      }`
    )
  }

  console.log("\n── History ──────────────────────────────────────────────────")

  const movements = planHistory(ITEMS, itemIds, warehouse.id, storeIds, today, random)
  console.log(`  ${movements.length} movements over ${HISTORY_DAYS} days`)

  // Written in bulk rather than through StockLedgerService, which is otherwise
  // the sole writer (§5). The ledger pairs each movement with an incremental
  // inventory adjustment; for a few thousand seeded rows that is thousands of
  // round trips to build a world that is known up-front. The invariant the
  // ledger protects is preserved instead by DERIVING the closing balances from
  // these very rows below, and then asserting the two agree.
  /*
   * Documents BEFORE movements, because the movements reference them.
   *
   * Every warehouse-to-store delivery becomes a real indent (the store asking)
   * and a real GRN (the warehouse sending), created through the same service
   * methods the application uses — so they get proper `IND-`/`GRN-` numbering
   * and lines, rather than being fabricated directly in SQL.
   *
   * Adjustments and wastage are deliberately left documentless. A sale or a
   * shelf write-off has no dispatch note in reality either.
   */
  await createDispatchDocuments(pom, movements, warehouse.id)

  const BATCH = 500
  const writeBatch = pom.createStockMovements.bind(pom) as (
    rows: PlannedMovement[]
  ) => Promise<unknown>

  for (let i = 0; i < movements.length; i += BATCH) {
    // `dispatch_key` is planning state, not a column. Stripped here so the
    // insert matches the table.
    const batch = movements.slice(i, i + BATCH).map((movement) => {
      const { dispatch_key: _ignored, ...row } = movement
      return row
    })
    await writeBatch(batch as PlannedMovement[])
  }

  console.log("\n── Balances ─────────────────────────────────────────────────")

  const balances = new Map<string, number>()
  for (const movement of movements) {
    const key = `${movement.inventory_item_id}:${movement.location_id}`
    balances.set(key, (balances.get(key) ?? 0) + movement.quantity)
  }

  const levels = [...balances].map(([key, quantity]) => {
    const [inventoryItemId, locationId] = key.split(":")
    return {
      inventory_item_id: inventoryItemId,
      location_id: locationId,
      stocked_quantity: quantity,
    }
  })
  await inventory.createInventoryLevels(levels)

  // The newly listed item has no movements at all, so it needs a level of its
  // own — without one it would have no stock position to evaluate.
  const newItemId = itemIds.get("TATA-TEA-GOLD-500G") as string
  await inventory.createInventoryLevels([
    {
      inventory_item_id: newItemId,
      location_id: warehouse.id,
      stocked_quantity: 0,
    },
  ])

  console.log(`  ${levels.length + 1} inventory levels set from the ledger`)

  console.log("\n── Reorder rules ────────────────────────────────────────────")

  for (const item of ITEMS) {
    await pom.createReorderRules({
      inventory_item_id: itemIds.get(item.key),
      location_id: warehouse.id,
      min_quantity: Math.round(item.maxQuantity * 0.2),
      max_quantity: item.maxQuantity,
      safety_stock: item.safetyStock,
      consumption_window_days: 30,
      is_active: true,
      metadata: SEED_MARKER,
    })
  }
  console.log(`  ${ITEMS.length} warehouse rules`)

  console.log("\n── Packaging ────────────────────────────────────────────────")
  await seedPackaging(registry, itemIds)

  console.log("\n── Demand projection ────────────────────────────────────────")

  // The replenishment engine reads `item_daily_demand`, NOT the movement ledger
  // directly. Writing ninety days of movements is therefore not enough — until
  // the projection is rebuilt from them, every item reports `no_demand` and the
  // suggestions screen says nothing is needed while the warehouse runs dry.
  //
  // Stale rows are cleared first: they point at items retired by an earlier
  // catalogue and would otherwise sit alongside the new ones forever.
  const staleDemand = await pom.listItemDailyDemands({}, { take: 20000 })
  if (staleDemand.length > 0) {
    await pom.deleteItemDailyDemands(
      staleDemand.map((row) => row.id as string)
    )
  }
  await rebuildDemandProjection(registry)
  const rebuilt = await pom.listItemDailyDemands({}, { take: 20000 })
  console.log(
    `  cleared ${staleDemand.length} stale rows, rebuilt ${rebuilt.length}`
  )

  console.log("\n── Replenishment run ────────────────────────────────────────")

  // Suggestions are PERSISTED by a run, not computed when the page loads. Two
  // things follow: a fresh seed has an empty Reorder Suggestions screen until a
  // run happens, and any run from before a reseed leaves rows pointing at items
  // that no longer exist — which is worse, because the screen then shows
  // suggestions whose item cannot be resolved.
  const staleSuggestions = await pom.listReorderSuggestions({}, { take: 5000 })
  if (staleSuggestions.length > 0) {
    await pom.deleteReorderSuggestions(
      staleSuggestions.map((suggestion) => suggestion.id as string)
    )
  }
  const staleRuns = await pom.listReplenishmentRuns({}, { take: 5000 })
  if (staleRuns.length > 0) {
    await pom.deleteReplenishmentRuns(staleRuns.map((run) => run.id as string))
  }
  console.log(
    `  cleared ${staleSuggestions.length} stale suggestions from ${staleRuns.length} runs`
  )

  await executeReplenishmentRun(
    {
      pom: pom as never,
      inventory: inventory as never,
      demand: new DemandService({ pom: pom as never }),
    },
    {
      location_id: warehouse.id,
      // A live run persists its suggestions; a dry run would compute and discard
      // them, leaving the screen exactly as empty as before.
      mode: "live",
      budget_value: null,
      triggered_by: SEED_ACTOR,
    }
  )
  const fresh = await pom.listReorderSuggestions({}, { take: 5000 })
  console.log(`  ${fresh.length} suggestions persisted and on screen`)

  console.log("\n── Purchase orders ──────────────────────────────────────────")
  await seedPurchaseOrders(registry, itemIds, warehouse.id, today)

  console.log("\n── A draft indent per store ─────────────────────────────────")

  // Something to act on: the demo walkthrough starts by submitting one of these
  // rather than by typing a request from scratch.
  for (const storeId of storeIds) {
    await pom.createIndentWithLines({
      store_location_id: storeId,
      warehouse_location_id: warehouse.id,
      requested_by: SEED_ACTOR,
      notes: "Seeded draft — submit me to start the walkthrough",
      lines: [
        {
          inventory_item_id: itemIds.get("LAYS-CLASSIC-52G") as string,
          quantity_requested: 120,
        },
        {
          inventory_item_id: itemIds.get("AMUL-MILK-1L") as string,
          quantity_requested: 400,
        },
      ],
    })
  }
  console.log(`  ${storeIds.length} drafts in ${IndentStatus.DRAFT} status`)

  await verify(pom, inventory, balances)
  await summarise(pom, inventory, warehouse.id, itemIds)

  console.log(
    "\n✓ Demo data seeded. Every movement carries reason = \"SEED\" and every\n" +
      "  master carries metadata.seeded = true, so synthetic history stays\n" +
      "  distinguishable from captured demand (FR-32).\n"
  )
}

/**
 * Build the movement history.
 *
 * Shape: an opening receipt at the warehouse, weekly warehouse → store
 * dispatches, daily (or cadenced) store sales, and occasional wastage on
 * perishables. Sales are recorded as negative `adjustment` rows, which is what
 * a point-of-sale integration would post; wastage is its own type so
 * replenishment and forecasting can treat it differently (FR-21, EC-13).
 */
/**
 * Packaging units, ladders and tier rates (F6.1).
 *
 * **Units are shared; factors are not.** A case of soap holds 48 and a case of
 * oil holds 6, so the master carries only the name and every count lives on the
 * item's ladder. That is the distinction the demo has to make legible, and it
 * only reads as obvious once two items disagree about what a case is.
 *
 * **Rates are chosen to be verifiable in the head.** ₹456 ÷ 24 is exactly ₹19.
 * A demo figure that needs a calculator to check invites the audience to check
 * it, and the moment they reach for one they have stopped listening.
 *
 * Idempotent: re-running adopts existing units and rebuilds ladders in place.
 */
async function seedPackaging(
  registry: MedusaContainer,
  itemIds: Map<string, string>
): Promise<void> {
  // Resolved here rather than passed in: the service's own type is what the
  // calls need to satisfy, and restating its shape structurally just creates a
  // second definition to keep in step.
  const pom = registry.resolve(POM_MODULE)
  // Every unit any ladder mentions, deduped. Declaring them separately from the
  // ladders would be a second list to keep in step for no gain.
  const names: Record<string, string> = {
    PACKET: "Packet",
    POUCH: "Pouch",
    CAN: "Can",
    BAR: "Bar",
    BOTTLE: "Bottle",
    BOX: "Box",
    TUB: "Tub",
    PACK: "Pack",
    CASE: "Case",
    CARTON: "Carton",
    CRATE: "Crate",
  }
  const codes = [
    ...new Set(
      ITEMS.flatMap((item) => item.packaging?.tiers.map((t) => t.code) ?? [])
    ),
  ]

  const unitIds = new Map<string, string>()
  for (const code of codes) {
    const [existing] = await pom.listPackagingUnits({ code })
    if (existing) {
      unitIds.set(code, existing.id)
      continue
    }
    const created = await pom.createPackagingUnits({
      code,
      name: names[code] ?? code,
      is_active: true,
      metadata: SEED_MARKER,
    })
    unitIds.set(code, (Array.isArray(created) ? created[0] : created).id)
  }
  console.log(`  ${unitIds.size} packaging units`)

  let rungCount = 0
  let rateCount = 0
  let derivedCount = 0

  for (const item of ITEMS) {
    if (!item.packaging) {
      continue
    }
    const inventoryItemId = itemIds.get(item.key)
    if (!inventoryItemId) {
      continue
    }

    // Ascending, because tier N must already have tier N−1 beneath it to be
    // validated against (invariants I2 and I3).
    const tiers = [...item.packaging.tiers].sort((a, b) => a.factor - b.factor)

    for (const [index, tier] of tiers.entries()) {
      const packagingUnitId = unitIds.get(tier.code)
      if (!packagingUnitId) {
        // A tier naming a unit the loop above did not create means the two
        // lists have drifted; skipping quietly would leave a ladder with a gap.
        throw new Error(`Packaging unit ${tier.code} was never created`)
      }
      await pom.upsertPackagingRung({
        inventory_item_id: inventoryItemId,
        packaging_unit_id: packagingUnitId,
        tier: index + 1,
        conversion_factor: tier.factor,
        is_default_sales_unit: index === 0,
        metadata: SEED_MARKER,
      })
      rungCount++
    }

    // Re-read so each rate attaches to the rung id the service just wrote.
    const ladder = await pom.getPackagingLadder(inventoryItemId)
    for (const [index, tier] of tiers.entries()) {
      if (!tier.rate) {
        // Left to derive on purpose — see the type comment on `packaging`.
        derivedCount++
        continue
      }
      const rung = ladder[index]
      if (!rung) {
        continue
      }
      await pom.upsertPackagingPrice({
        product_packaging_id: rung.id,
        rate: tier.rate,
        currency: "INR",
        basis: "absolute",
        metadata: SEED_MARKER,
      })
      rateCount++
    }
  }

  const unpacked = ITEMS.filter((item) => !item.packaging).length
  console.log(`  ${rungCount} ladder rungs across ${ITEMS.length - unpacked} items`)
  console.log(`  ${rateCount} rates set, ${derivedCount} left to derive`)
  console.log(`  ${unpacked} item(s) deliberately unpackaged`)
}

/**
 * A purchase-order history the automation demo can stand on.
 *
 * **Every order is whole packs.** A PO for 100 packets of an item that ships in
 * cases of 24 is not a thing a supplier can fulfil, and seeding one would
 * quietly contradict the pack advice the same demo is about to show. Quantities
 * here are multiples of the vendor's order multiple, and the case count is
 * stated in the notes so a viewer can check.
 *
 * **Spread across the lifecycle**, because a list of twelve drafts demonstrates
 * nothing. Closed and delivered orders sit in the past, approved ones are in
 * flight, and the drafts are what a buyer would act on today.
 *
 * Dates run backwards from today so the list reads as a working history rather
 * than a batch created at one moment.
 */
async function seedPurchaseOrders(
  registry: MedusaContainer,
  itemIds: Map<string, string>,
  warehouseId: string,
  today: Date
): Promise<void> {
  const pom = registry.resolve(POM_MODULE)

  const vendors = await pom.listVendors({})
  const vendorByCode = new Map(
    vendors.map((vendor) => [vendor.vendor_code as string, vendor.id as string])
  )

  /** itemKey, vendor code, packs ordered, the pack size, status, days ago. */
  const orders: {
    itemKey: string
    vendorCode: string
    packs: number
    packSize: number
    packName: string
    /** The literal union, not `string` — the model rejects anything else. */
    status: (typeof PurchaseOrderStatus)[keyof typeof PurchaseOrderStatus]
    daysAgo: number
    received?: number
    /**
     * Days from order to expected delivery, overriding the 7-day default.
     *
     * The only way to seed a LATE order: expected delivery is otherwise always
     * a week out, so it can never fall after the item's depletion date.
     */
    leadDays?: number
  }[] = [
    // ── Settled: the trading history behind the current stock position ──────
    //
    // Closed and delivered orders carry no `on_order`, so they colour the list
    // without touching what the engine thinks is already coming.
    { itemKey: "LAYS-CLASSIC-52G", vendorCode: "SEED-V-METRO", packs: 30, packSize: 24, packName: "cases", status: "closed", daysAgo: 62 },
    { itemKey: "AMUL-MILK-1L", vendorCode: "SEED-V-DAIRY", packs: 400, packSize: 12, packName: "crates", status: "closed", daysAgo: 55 },
    { itemKey: "FORTUNE-OIL-5L", vendorCode: "SEED-V-METRO", packs: 60, packSize: 6, packName: "cases", status: "closed", daysAgo: 48 },
    { itemKey: "LIFEBUOY-SOAP-125G", vendorCode: "SEED-V-HOUSEHOLD", packs: 20, packSize: 48, packName: "cases", status: "delivered", daysAgo: 34 },
    { itemKey: "LAYS-CLASSIC-52G", vendorCode: "SEED-V-METRO", packs: 45, packSize: 24, packName: "cases", status: "delivered", daysAgo: 27 },

    // ── In flight ───────────────────────────────────────────────────────────
    //
    // **Which items these sit on is load-bearing.** Submitted, approved,
    // in-progress and partially-delivered orders count as `on_order`, so the
    // engine adds them to the inventory position and stops suggesting the item.
    //
    // An earlier version put them on Lay's, Amul, Fortune and Dove — the four
    // the demo needs to trigger — and "Generate from Demand" then correctly
    // proposed nothing but a single leftover. They now sit on the items that
    // should stay quiet, which is also the more truthful arrangement: those are
    // quiet BECAUSE stock is already on its way.
    { itemKey: "LIFEBUOY-SOAP-125G", vendorCode: "SEED-V-HOUSEHOLD", packs: 60, packSize: 48, packName: "cases", status: "submitted", daysAgo: 2 },
    { itemKey: "SURF-EXCEL-1KG", vendorCode: "SEED-V-DAIRY", packs: 40, packSize: 9, packName: "cases", status: "approved", daysAgo: 4 },
    { itemKey: "TATA-TEA-GOLD-500G", vendorCode: "SEED-V-METRO", packs: 12, packSize: 10, packName: "cases", status: "in_progress", daysAgo: 6 },
    { itemKey: "PEPSI-DIET-300ML", vendorCode: "SEED-V-HOUSEHOLD", packs: 100, packSize: 1, packName: "bottles", status: "partially_delivered", daysAgo: 9, received: 60 },

    // ── No seeded drafts ───────────────────────────────────────────────────
    //
    // Two draft orders used to sit here, quoting the engine's own suggested
    // quantities for Lay's and Fortune so the demo could show a suggestion and
    // its draft side by side.
    //
    // They are gone because they pre-answered the thing the demo is meant to
    // DO. Both items are actionable suggestions, so the screen opened with
    // them already marked "Draft raised" and greyed out — leaving the buyer
    // nothing to act on, and making the reorder flow look finished before it
    // had been demonstrated.
    //
    // A draft raised live during the demo produces the same state, and shows
    // the step that created it.

    // ── One order per fulfilment state ──────────────────────────────────────
    //
    // The Reorder Suggestions tracker reports where the response to a
    // suggestion has got to, and every stage needs a live example or the
    // column cannot be demonstrated — or reviewed.
    //
    // Each is placed on an item whose suggestion is actionable, because a PO
    // against a `no_demand` item never surfaces. That is why Tata Tea and
    // Pepsi, which already carry orders, do not appear here.
    //
    // NOT on Lay's: it stays clean so the demo can raise a draft live and show
    // the step that creates one. Seeding every state would pre-answer the
    // thing the flow exists to demonstrate.
    // Butter for "sent for approval": it has real demand history, so it has a
    // depletion date and therefore a stage to report. Dove does not —
    // `insufficient_history` leaves the date null and the row cannot show one.
    { itemKey: "AMUL-BUTTER-500G", vendorCode: "SEED-V-DAIRY", packs: 20, packSize: 10, packName: "packs", status: "submitted", daysAgo: 1, leadDays: 4 },
    // Short lead so it lands BEFORE Fortune runs out — the plain
    // "awaiting receipt" case, against the late one below.
    { itemKey: "FORTUNE-OIL-5L", vendorCode: "SEED-V-METRO", packs: 30, packSize: 6, packName: "cases", status: "approved", daysAgo: 2, leadDays: 3 },
    // Deliberately late: ordered 4 days ago with a 10-day lead, so it arrives
    // well after Lifebuoy runs out. This is the case the tracker earns its
    // keep for, and it was previously impossible to see.
    { itemKey: "LIFEBUOY-SOAP-125G", vendorCode: "SEED-V-HOUSEHOLD", packs: 40, packSize: 12, packName: "cases", status: "approved", daysAgo: 4, leadDays: 10 },
    { itemKey: "AMUL-BUTTER-500G", vendorCode: "SEED-V-DAIRY", packs: 40, packSize: 10, packName: "packs", status: "partially_delivered", daysAgo: 5, received: 250 },
  ]

  const byStatus = new Map<string, number>()
  let sequence = 1

  for (const order of orders) {
    const vendorId = vendorByCode.get(order.vendorCode)
    const inventoryItemId = itemIds.get(order.itemKey)
    if (!vendorId || !inventoryItemId) {
      continue
    }

    const item = ITEMS.find((candidate) => candidate.key === order.itemKey)
    const tierOne = item?.packaging?.tiers.find((tier) => tier.factor === 1)
    const unitCost = tierOne?.rate ? Math.round(Number(tierOne.rate) * 0.75) : 100

    const quantity = order.packs * order.packSize
    const total = quantity * unitCost
    const orderDate = new Date(today.getTime() - order.daysAgo * MS_PER_DAY)
    // Expected delivery sits a week out from the order, which is the middle of
    // the three vendors' lead times — unless the order names its own, which is
    // how a deliberately LATE delivery is expressed.
    const expected = new Date(
      orderDate.getTime() + (order.leadDays ?? 7) * MS_PER_DAY
    )

    const created = await pom.createPurchaseOrders({
      po_number: `PO-DEMO-${String(sequence).padStart(4, "0")}`,
      vendor_id: vendorId,
      location_id: warehouseId,
      origin: "manual",
      status: order.status,
      order_date: orderDate,
      expected_delivery_date: expected,
      total_amount: total,
      currency: "INR",
      created_by: SEED_ACTOR,
      notes: `${order.packs} ${order.packName} × ${order.packSize} = ${quantity} units`,
      metadata: SEED_MARKER,
    })
    const purchaseOrderId = (Array.isArray(created) ? created[0] : created).id

    await pom.createPurchaseOrderLineItems({
      purchase_order_id: purchaseOrderId,
      inventory_item_id: inventoryItemId,
      description: item?.title ?? order.itemKey,
      part_id: order.itemKey,
      quantity_ordered: quantity,
      quantity_received: order.received ?? 0,
      unit_of_measure: "EA",
      unit_price: unitCost,
      total_price: total,
      expected_delivery_date: expected,
      metadata: SEED_MARKER,
    })

    // A submitted PO needs a PENDING APPROVAL ROW to be approvable — the
    // workflow refuses with "No pending approval found for this PO" without
    // one. Seeding the status alone produced orders that looked ready to
    // approve and rejected every attempt.
    if (order.status === PurchaseOrderStatus.SUBMITTED) {
      await pom.createPurchaseOrderApprovals({
        purchase_order_id: purchaseOrderId,
        approver_id: "pending",
        approval_level: 1,
        status: "pending",
        comments: null,
      })
    }

    byStatus.set(order.status, (byStatus.get(order.status) ?? 0) + 1)
    sequence++
  }

  console.log(`  ${sequence - 1} purchase orders across the lifecycle`)
  console.log(
    `  ${[...byStatus.entries()]
      .map(([status, count]) => `${count} ${status}`)
      .join(", ")}`
  )
}

function planHistory(
  items: SeedItem[],
  itemIds: Map<string, string>,
  warehouseId: string,
  storeIds: string[],
  today: Date,
  random: () => number
): PlannedMovement[] {
  const movements: PlannedMovement[] = []

  const at = (daysAgo: number): Date =>
    new Date(today.getTime() - daysAgo * MS_PER_DAY)

  const push = (
    inventoryItemId: string,
    locationId: string,
    quantity: number,
    movementType: string,
    daysAgo: number,
    dispatchKey?: string
  ): void => {
    if (quantity === 0) {
      return
    }
    movements.push({
      inventory_item_id: inventoryItemId,
      location_id: locationId,
      quantity,
      movement_type: movementType,
      occurred_at: at(daysAgo),
      reason: SEED_REASON,
      created_by: SEED_ACTOR,
      dispatch_key: dispatchKey,
    })
  }

  for (const item of items) {
    const itemId = itemIds.get(item.key) as string

    // The opening receipt is pushed AFTER the dispatches are known — see the
    // note on ENDING_COVER_DAYS. `dispatchedTotal` accumulates below.
    let dispatchedTotal = 0
    const openingIndex = movements.length

    if (item.dailyDemand === 0) {
      // An item with stock but no demand gets a recent restock, so there is an
      // observation INSIDE the 30-day averaging window. Without one the engine
      // sees nothing in the window and reports `insufficient_history` — true,
      // but not the fact worth surfacing about an item nobody is buying.
      if (item.openingStock > 0) {
        push(itemId, warehouseId, 20, MovementType.PO_RECEIPT, 20)
      }
      continue
    }

    for (const storeId of storeIds) {
      // ── 1. Decide what the store SELLS, before deciding what it receives ──
      //
      // An earlier version estimated the weekly dispatch from the mean daily
      // demand and a 10% margin. That silently under-supplied the slow movers:
      // with a cadence of several days, one sale lands the whole period's
      // volume at once, and a busy weekday on top of the growth trend can put a
      // single event 60% above the mean the estimate was built from. Stores
      // went negative — the ledger still agreed with the balances, so NFR-1
      // held and the numbers were nonsense anyway.
      //
      // Planning sales first and supplying against the real figures removes the
      // guess entirely.
      const sales: { daysAgo: number; sold: number; wasted: number }[] = []

      for (
        let daysAgo = HISTORY_DAYS - 2;
        daysAgo >= 0;
        daysAgo -= item.cadenceDays
      ) {
        // Three effects, each doing different work. The weekday factor gives
        // the series a shape a human recognises; the slow trend stops the
        // oldest and newest weeks being interchangeable; the noise stops the
        // whole thing looking generated. Together they produce a standard
        // deviation the safety-stock formula can actually use.
        const date = at(daysAgo)
        const weekday = WEEKDAY_FACTOR[date.getUTCDay()]
        // ~15% growth across the window, so recent demand reads slightly higher
        // than the three-month average — which is what makes a trailing average
        // visibly conservative, exactly the limitation F5.2 exists to fix.
        const trend = 1 + 0.15 * ((HISTORY_DAYS - daysAgo) / HISTORY_DAYS)
        const noise = 0.85 + random() * 0.3

        const sold = Math.max(
          1,
          Math.round(
            item.dailyDemand * item.cadenceDays * weekday * trend * noise
          )
        )

        // Perishables lose a little at the shelf. This is what makes the
        // wastage-vs-sales distinction visible in the seeded data.
        const wasted =
          item.perishable && random() < 0.25
            ? Math.max(1, Math.round(sold * 0.05))
            : 0

        sales.push({ daysAgo, sold, wasted })
      }

      // ── 2. Supply against what was actually planned ──────────────────────
      for (let daysAgo = HISTORY_DAYS - 1; daysAgo > 0; daysAgo -= 7) {
        // Everything leaving the shelf in the seven days this delivery covers,
        // plus a fifth again so the store is never at exactly zero — a real
        // store carries a little slack, and a balance that lands on zero every
        // week looks synthetic.
        const weekOutflow = sales
          .filter(
            (sale) => sale.daysAgo <= daysAgo && sale.daysAgo > daysAgo - 7
          )
          .reduce((sum, sale) => sum + sale.sold + sale.wasted, 0)

        const dispatch = Math.max(1, Math.ceil(weekOutflow * 1.2))
        dispatchedTotal += dispatch

        /*
         * Both halves share one key, so they are later recognised as a single
         * delivery rather than two unrelated movements.
         *
         * Keyed by store and day, NOT by item: a real dispatch note covers
         * everything going to that store on that run. Keying per item would
         * produce one document per line, which is exactly the unrealistic
         * shape this change exists to remove.
         */
        const dispatchKey = `${storeId}:${daysAgo}`
        push(
          itemId,
          warehouseId,
          -dispatch,
          MovementType.INDENT_ISSUE,
          daysAgo,
          dispatchKey
        )
        push(
          itemId,
          storeId,
          dispatch,
          MovementType.GRN_RECEIPT,
          daysAgo,
          dispatchKey
        )
      }

      // ── 3. Record the sales themselves ───────────────────────────────────
      for (const sale of sales) {
        push(itemId, storeId, -sale.sold, MovementType.ADJUSTMENT, sale.daysAgo)
        if (sale.wasted > 0) {
          push(
            itemId,
            storeId,
            -sale.wasted,
            MovementType.WASTAGE,
            sale.daysAgo
          )
        }
      }
    }

    // ── 4. Open with exactly what the three months consumed, plus a tail ───
    //
    // Working backwards from the ending position is the only way to control
    // what the demo actually shows. A fixed opening figure lands wherever three
    // months of demand happens to leave it — which was either far above every
    // reorder point (the engine looks inert) or below zero (the seed
    // contradicts its own ledger). Both happened while tuning this.
    if (item.openingStock > 0 || dispatchedTotal > 0) {
      const coverDays =
        ENDING_COVER_DAYS[item.key] ?? DEFAULT_ENDING_COVER_DAYS
      // Warehouse demand is the sum of its stores, which is what the engine
      // computes too — so the cover figure means the same thing in both places.
      const warehouseDailyDemand = item.dailyDemand * storeIds.length
      const tail = Math.round(warehouseDailyDemand * coverDays)

      movements.splice(openingIndex, 0, {
        inventory_item_id: itemId,
        location_id: warehouseId,
        quantity: dispatchedTotal + tail,
        movement_type: MovementType.PO_RECEIPT,
        occurred_at: at(HISTORY_DAYS),
        reason: SEED_REASON,
        created_by: SEED_ACTOR,
      })
    }
  }

  return movements
}

/**
 * Turn planned dispatch movements into real indents and GRNs.
 *
 * **Why the documents are derived from the ledger, not written alongside it.**
 * The movements are the source of truth for what moved. Building the documents
 * from those same rows means a dispatch note can never claim a quantity the
 * ledger does not show — a disagreement that would be invisible until someone
 * reconciled the two by hand.
 *
 * Each delivery produces the pair a real operation produces:
 *
 *   - an **indent**, the store asking for stock, marked `fulfilled`
 *   - a **GRN**, the warehouse sending it, marked `received`
 *
 * Both are created through the service methods the application itself uses, so
 * they get proper `IND-`/`GRN-` numbering and real line rows rather than being
 * fabricated directly in SQL.
 *
 * The movements are then stamped with `reference_type`/`reference_id`, which is
 * what lets the stock ledger name the cause of each row.
 *
 * Adjustments and wastage are untouched: a sale or a shelf write-off genuinely
 * has no dispatch note, and inventing one would make the data less realistic.
 */
async function createDispatchDocuments(
  pom: {
    createIndentWithLines(input: Record<string, unknown>): Promise<unknown>
    createGrn(input: Record<string, unknown>): Promise<unknown>
    updateIndents(input: Record<string, unknown>): Promise<unknown>
  },
  movements: PlannedMovement[],
  warehouseId: string
): Promise<void> {
  // ── Gather the movements back into the deliveries they came from ──────────
  const dispatches = new Map<string, PlannedDispatch>()

  for (const movement of movements) {
    if (!movement.dispatch_key) {
      continue
    }
    /*
     * The receipt half carries the store; the issue half is at the warehouse.
     * Reading the store from the RECEIPT avoids inferring it from the key.
     *
     * Both halves are handled without assuming which arrives first. An earlier
     * version only set the store when CREATING the entry, and the issue is
     * pushed first — so every dispatch kept an empty store, every one failed
     * the completeness check below, and the seed created no documents at all
     * while reporting success.
     */
    const isReceipt = movement.movement_type === MovementType.GRN_RECEIPT

    let dispatch = dispatches.get(movement.dispatch_key)
    if (!dispatch) {
      dispatch = {
        key: movement.dispatch_key,
        store_location_id: "",
        warehouse_location_id: warehouseId,
        occurred_at: movement.occurred_at,
        lines: [],
      }
      dispatches.set(movement.dispatch_key, dispatch)
    }

    if (isReceipt) {
      dispatch.store_location_id = movement.location_id
      dispatch.lines.push({
        inventory_item_id: movement.inventory_item_id,
        quantity: Math.abs(movement.quantity),
      })
    }
  }

  // A key whose store never resolved means the receipt half is missing, which
  // would produce a document describing a delivery to nowhere.
  const complete = [...dispatches.values()].filter(
    (dispatch) => dispatch.store_location_id && dispatch.lines.length > 0
  )

  console.log("\n── Documents ────────────────────────────────────────────────")
  console.log(`Creating ${complete.length} dispatches (indent + GRN each)…`)

  const referenceByKey = new Map<string, string>()

  for (const dispatch of complete) {
    // The store asks first. Requested a day ahead of the movement, because an
    // indent raised the instant stock moves is not how a store operates.
    const requestedAt = new Date(dispatch.occurred_at.getTime() - MS_PER_DAY)

    const indentResult = await pom.createIndentWithLines({
      store_location_id: dispatch.store_location_id,
      warehouse_location_id: dispatch.warehouse_location_id,
      requested_by: SEED_ACTOR,
      requested_date: requestedAt,
      required_by_date: dispatch.occurred_at,
      notes: SEED_REASON,
      lines: dispatch.lines.map((line) => ({
        inventory_item_id: line.inventory_item_id,
        quantity_requested: line.quantity,
      })),
    })
    const indent = (Array.isArray(indentResult) ? indentResult[0] : indentResult) as {
      id: string
    }

    // Fulfilled, because the movements prove it was: the stock has already
    // left the warehouse and arrived at the store.
    await pom.updateIndents({
      id: indent.id,
      status: IndentStatus.FULFILLED,
    })

    const grnResult = await pom.createGrn({
      indent_id: indent.id,
      from_location_id: dispatch.warehouse_location_id,
      to_location_id: dispatch.store_location_id,
      status: GrnStatus.RECEIVED,
      dispatched_at: dispatch.occurred_at,
      dispatched_by: SEED_ACTOR,
      notes: SEED_REASON,
      lines: dispatch.lines.map((line) => ({
        inventory_item_id: line.inventory_item_id,
        quantity_dispatched: line.quantity,
      })),
    })
    const grn = (Array.isArray(grnResult) ? grnResult[0] : grnResult) as {
      id: string
    }

    referenceByKey.set(dispatch.key, grn.id)
  }

  // ── Stamp the reference back onto the movements ──────────────────────────
  let stamped = 0
  for (const movement of movements) {
    const grnId = movement.dispatch_key
      ? referenceByKey.get(movement.dispatch_key)
      : undefined
    if (grnId) {
      movement.reference_type = "grn"
      movement.reference_id = grnId
      stamped += 1
    }
  }

  console.log(`  ${complete.length} indents, ${complete.length} GRNs`)
  console.log(`  ${stamped} movements linked to their dispatch note`)
}

/**
 * Assert the closing balances agree with the ledger (NFR-1).
 *
 * The seed bypasses `StockLedgerService`, so this is not a formality: it is the
 * check that makes the bypass safe. A seed that quietly disagreed with its own
 * history would discredit the first suggestion anyone looked at.
 */
async function verify(
  pom: {
    listStockMovements(
      filters: Record<string, unknown>
    ): Promise<{ quantity: number }[]>
  },
  inventory: {
    listInventoryLevels(filters: {
      inventory_item_id: string
      location_id: string
    }): Promise<{ stocked_quantity: number }[]>
  },
  balances: Map<string, number>
): Promise<void> {
  console.log("\n── Verification (NFR-1) ─────────────────────────────────────")

  let checked = 0
  for (const [key, expected] of balances) {
    const [inventoryItemId, locationId] = key.split(":")

    const [level] = await inventory.listInventoryLevels({
      inventory_item_id: inventoryItemId,
      location_id: locationId,
    })

    if (Number(level?.stocked_quantity ?? 0) !== expected) {
      throw new Error(
        `Seeded balance disagrees with the ledger for ${key}: ` +
          `level ${level?.stocked_quantity}, ledger ${expected}`
      )
    }
    checked++
  }

  console.log(`  ✓ ${checked} balances match their ledger totals`)
}

/**
 * Print what the suggestions endpoint will say about the seeded warehouse.
 *
 * Not decoration: it is the seed asserting it produced a USEFUL dataset. A demo
 * where every row reads `ok` teaches nothing, and one missing `no_demand` hides
 * the distinction that took the most explaining. This runs the real engine, so
 * the table cannot drift from what the endpoint returns.
 */
async function summarise(
  pom: {
    listReorderRules(filters: Record<string, unknown>): Promise<Record<string, unknown>[]>
    listStockMovements(filters: Record<string, unknown>): Promise<unknown[]>
    getReorderVendorTermsBatch(
      itemIds: string[],
      preferred: Map<string, string | null>
    ): Promise<Map<string, NonNullable<Parameters<typeof evaluateReorder>[0]["vendor"]>>>
  },
  inventory: {
    listInventoryLevels(filters: {
      inventory_item_id: string
      location_id: string
    }): Promise<{ stocked_quantity?: number; reserved_quantity?: number; incoming_quantity?: number }[]>
  },
  warehouseId: string,
  itemIds: Map<string, string>
): Promise<void> {
  console.log("\n── What the suggestions endpoint will show ──────────────────")

  const skuByItemId = new Map([...itemIds].map(([sku, id]) => [id, sku]))
  const rules = await pom.listReorderRules({
    location_id: warehouseId,
    is_active: true,
  })
  const ids = rules.map((rule) => rule.inventory_item_id as string)
  const terms = await pom.getReorderVendorTermsBatch(ids, new Map())
  const now = new Date()
  const seenStatuses = new Set<string>()

  for (const rule of rules) {
    const itemId = rule.inventory_item_id as string
    const [level] = await inventory.listInventoryLevels({
      inventory_item_id: itemId,
      location_id: warehouseId,
    })
    const movements = (await pom.listStockMovements({
      inventory_item_id: itemId,
      location_id: warehouseId,
    })) as ConsumingMovement[]

    const suggestion = evaluateReorder({
      inventory_item_id: itemId,
      location_id: warehouseId,
      stocked_quantity: Number(level?.stocked_quantity ?? 0),
      reserved_quantity: Number(level?.reserved_quantity ?? 0),
      incoming_quantity: Number(level?.incoming_quantity ?? 0),
      ...summariseConsumption(movements, Number(rule.consumption_window_days ?? 30), now),
      rule: {
        min_quantity: Number(rule.min_quantity),
        max_quantity: Number(rule.max_quantity),
        safety_stock: Number(rule.safety_stock ?? 0),
        reorder_point: null,
        review_period_days: 1,
        consumption_window_days: Number(rule.consumption_window_days ?? 30),
      },
      vendor: terms.get(itemId) ?? null,
    })

    seenStatuses.add(suggestion.status)

    console.log(
      `  ${String(skuByItemId.get(itemId)).padEnd(14)}` +
        `stock ${String(suggestion.available).padStart(6)}  ` +
        `${suggestion.consumption_rate_per_day.toFixed(1).padStart(6)}/day  ` +
        `lead ${String(suggestion.lead_time_days ?? "—").padStart(3)}  ` +
        `cover ${(suggestion.days_of_cover?.toFixed(1) ?? "—").padStart(6)}  ` +
        `${suggestion.status.padEnd(21)}` +
        `${suggestion.should_order ? `ORDER ${suggestion.suggested_quantity}` : ""}`
    )
  }

  // The catalogue exists to exercise all four. If one stops appearing, the demo
  // has quietly lost the case it was built to show.
  const expected = ["ok", "no_demand", "no_vendor", "insufficient_history"]
  const missing = expected.filter((status) => !seenStatuses.has(status))
  if (missing.length) {
    throw new Error(
      `Seeded data no longer produces these statuses: ${missing.join(", ")}`
    )
  }
  console.log("\n  ✓ all four statuses represented")
}
