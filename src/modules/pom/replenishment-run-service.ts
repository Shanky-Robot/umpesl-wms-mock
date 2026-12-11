/**
 * The replenishment run (F5.1 §6.2) — the half that touches the world.
 *
 * Everything decision-shaped lives in {@link planReplenishment}, which is pure.
 * This file only gathers inputs, calls it once per rule, fits the result inside
 * a budget and writes what happened. Keeping the split sharp is what lets the
 * hard cases be unit tests instead of database fixtures.
 *
 * **A run always leaves a row**, including when it is suppressed and when it
 * fails part-way. A missing row cannot be told apart from a scheduler that
 * never fired, and "why did nothing get ordered last night?" is the first
 * question anyone asks.
 */

import { Modules } from "@medusajs/framework/utils"

import { toMoney } from "./money"
import { LocationType } from "./models/location-profile"
import { PurchaseOrderStatus } from "./models/purchase-order"
import { IndentStatus } from "./models/indent"
import { RunMode, RunStatus } from "./models/replenishment-run"
import {
  ENGINE_VERSION,
  allocateBudget,
  planReplenishment,
  type PlanInput,
  type SuggestionPlan,
} from "./replenishment-planner"
import type { Weekday } from "./replenishment-projection"
import type { SourcingCandidate } from "./vendor-selection"

/** PO lines in these states are stock already bought but not yet arrived (PA-6). */
const ON_ORDER_STATUSES: string[] = [
  PurchaseOrderStatus.SUBMITTED,
  PurchaseOrderStatus.APPROVED,
  PurchaseOrderStatus.IN_PROGRESS,
  PurchaseOrderStatus.PARTIALLY_DELIVERED,
]

/** Indents in these states have claimed stock that has not left yet (PA-7). */
const COMMITTED_STATUSES: string[] = [
  IndentStatus.APPROVED,
  IndentStatus.PARTIALLY_FULFILLED,
]

export interface RunOptions {
  location_id: string
  mode?: "live" | "dry_run"
  triggered_by: string
  /** Total spend this run may commit. Null is unbounded. */
  budget_value?: number | null
  /**
   * Averaging window, overriding each rule's own.
   *
   * The manual trigger sets one window for the whole run so every suggestion
   * is comparable — a mix of windows across items produces numbers nobody can
   * weigh against each other. Scheduled runs omit it and each rule keeps its
   * own.
   */
  history_days?: number
  /** Overridden only by tests; production always means now. */
  now?: Date
}

export interface RunResult {
  run_id: string
  status: string
  counts_by_status: Record<string, number>
  suggestions: SuggestionPlan[]
  suppressed_reason: string | null
}

/** Loosely typed: the generated service methods return `any`-shaped rows. */
type Row = Record<string, unknown>

interface PomStore {
  listLocationProfiles(filters: Row, config?: Row): Promise<Row[]>
  listReorderRules(filters: Row, config?: Row): Promise<Row[]>
  listItemProfiles(filters: Row, config?: Row): Promise<Row[]>
  listVendorItems(filters: Row, config?: Row): Promise<Row[]>
  listVendors(filters: Row, config?: Row): Promise<Row[]>
  listPurchaseOrders(filters: Row, config?: Row): Promise<Row[]>
  listPurchaseOrderLineItems(filters: Row, config?: Row): Promise<Row[]>
  listIndents(filters: Row, config?: Row): Promise<Row[]>
  listIndentLines(filters: Row, config?: Row): Promise<Row[]>
  listDemandOverrides(filters: Row, config?: Row): Promise<Row[]>
  createReplenishmentRuns(data: Row): Promise<Row | Row[]>
  updateReplenishmentRuns(data: Row): Promise<unknown>
  createReorderSuggestions(data: Row[]): Promise<unknown>
}

/** The inventory-level fields a run reads (a subset of Medusa's InventoryLevelDTO). */
interface InventoryLevelRow {
  inventory_item_id: string
  stocked_quantity?: unknown
  reserved_quantity?: unknown
}

interface InventoryStore {
  listInventoryLevels(filters: Row, config?: Row): Promise<InventoryLevelRow[]>
}

interface DemandProviderLike {
  getDemand(query: {
    inventory_item_id: string
    location_id: string
    from_date: Date
    to_date: Date
  }): Promise<{
    mean_daily_units: number
    std_dev_daily_units: number
    sample_days: number
    source: string
    is_reliable: boolean
  }>
}

const number = (value: unknown, fallback = 0): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const first = <T>(value: T | T[]): T =>
  Array.isArray(value) ? value[0] : value

/**
 * Run the engine over one warehouse.
 *
 * Store rules are filtered out rather than rejected: a warehouse short of
 * stock needs a purchase order, a store short of stock needs an indent, and
 * those are different documents with different counterparties. Filtering on the
 * location's own profile means a caller cannot get store suggestions by
 * crafting a request.
 */
export async function executeReplenishmentRun(
  deps: {
    pom: PomStore
    inventory: InventoryStore
    demand: DemandProviderLike
  },
  options: RunOptions
): Promise<RunResult> {
  const { pom, inventory, demand } = deps
  const now = options.now ?? new Date()
  const mode = options.mode ?? RunMode.LIVE

  const runRow = first(
    await pom.createReplenishmentRuns({
      location_id: options.location_id,
      mode,
      status: RunStatus.RUNNING,
      started_at: now,
      engine_version: ENGINE_VERSION,
      triggered_by: options.triggered_by,
    })
  )
  const runId = String(runRow.id)

  const fail = async (message: string): Promise<RunResult> => {
    await pom.updateReplenishmentRuns({
      selector: { id: runId },
      data: {
        status: RunStatus.FAILED,
        finished_at: new Date(),
        error_message: message,
      },
    })
    return {
      run_id: runId,
      status: RunStatus.FAILED,
      counts_by_status: {},
      suggestions: [],
      suppressed_reason: null,
    }
  }

  try {
    const [profile] = await pom.listLocationProfiles({
      stock_location_id: options.location_id,
    })

    if (!profile || profile.location_type !== LocationType.WAREHOUSE) {
      return await fail(
        "Replenishment runs against warehouses only — a store is restocked by indent, not by purchase order"
      )
    }

    const rules = await pom.listReorderRules(
      { location_id: options.location_id, is_active: true },
      { take: 1000 }
    )

    if (rules.length === 0) {
      await pom.updateReplenishmentRuns({
        selector: { id: runId },
        data: {
          status: RunStatus.COMPLETED,
          finished_at: new Date(),
          counts_by_status: {},
        },
      })
      return {
        run_id: runId,
        status: RunStatus.COMPLETED,
        counts_by_status: {},
        suggestions: [],
        suppressed_reason: null,
      }
    }

    const itemIds = [
      ...new Set(rules.map((rule) => String(rule.inventory_item_id))),
    ]

    // ── Gather, in bulk ────────────────────────────────────────────────
    // One query per concern rather than per item: a warehouse with 2,000 rules
    // would otherwise open 10,000 round trips, and the run has a scheduling
    // window to fit inside (NFR).
    const [levels, itemProfiles, mappings, vendors, overrides] =
      await Promise.all([
        inventory.listInventoryLevels(
          { inventory_item_id: itemIds, location_id: [options.location_id] },
          { take: 5000 }
        ),
        pom.listItemProfiles({ inventory_item_id: itemIds }, { take: 5000 }),
        pom.listVendorItems({ inventory_item_id: itemIds }, { take: 5000 }),
        pom.listVendors({}, { take: 1000 }),
        pom.listDemandOverrides({ inventory_item_id: itemIds }, { take: 5000 }),
      ])

    const [onOrder, committed] = await Promise.all([
      readOnOrder(pom, itemIds),
      readCommitted(pom, itemIds, options.location_id),
    ])

    const levelByItem = new Map(
      levels.map((level) => [String(level.inventory_item_id), level])
    )
    const profileByItem = new Map(
      itemProfiles.map((row) => [String(row.inventory_item_id), row])
    )
    const vendorById = new Map(vendors.map((row) => [String(row.id), row]))

    const mappingsByItem = new Map<string, Row[]>()
    for (const mapping of mappings) {
      const key = String(mapping.inventory_item_id)
      mappingsByItem.set(key, [...(mappingsByItem.get(key) ?? []), mapping])
    }

    const overridesByItem = new Map<string, Row[]>()
    for (const override of overrides) {
      const key = String(override.inventory_item_id)
      overridesByItem.set(key, [...(overridesByItem.get(key) ?? []), override])
    }

    // ── Plan, one rule at a time ───────────────────────────────────────
    const plans: SuggestionPlan[] = []

    for (const rule of rules) {
      const itemId = String(rule.inventory_item_id)
      const windowDays =
        options.history_days ?? number(rule.consumption_window_days, 30)

      const signal = await demand.getDemand({
        inventory_item_id: itemId,
        location_id: options.location_id,
        from_date: new Date(now.getTime() - windowDays * 86_400_000),
        to_date: now,
      })

      const candidates = (mappingsByItem.get(itemId) ?? []).map((mapping) =>
        toCandidate(mapping, vendorById.get(String(mapping.vendor_id)))
      )

      // Terms for EVERY candidate, not the first one. Which vendor wins is
      // decided inside the planner by the ladder, and passing one guess up
      // front would compute `R` against a supplier we are not buying from.
      const termsByVendor = new Map(
        candidates.map((candidate) => {
          const vendorRow = vendorById.get(candidate.vendor_id)
          return [
            candidate.vendor_id,
            {
              order_calendar:
                (vendorRow?.order_calendar as Weekday[] | null) ?? null,
              fill_rate_bps: null,
              min_order_value:
                vendorRow?.min_order_value == null
                  ? null
                  : number(vendorRow.min_order_value),
            },
          ]
        })
      )

      const level = levelByItem.get(itemId)
      const itemProfile = profileByItem.get(itemId)

      plans.push(
        planReplenishment(
          buildPlanInput({
            rule,
            itemId,
            locationId: options.location_id,
            now,
            signal,
            level,
            itemProfile,
            candidates,
            termsByVendor,
            onOrder: onOrder.get(itemId) ?? 0,
            committed: committed.get(itemId) ?? 0,
            overrides: overridesByItem.get(itemId) ?? [],
          })
        )
      )
    }

    // ── Fit the run inside its budget ──────────────────────────────────
    const allocation = allocateBudget(plans, options.budget_value ?? null)

    // ── Persist ────────────────────────────────────────────────────────
    const counts: Record<string, number> = {}
    for (const plan of allocation.plans) {
      counts[plan.status] = (counts[plan.status] ?? 0) + 1
    }

    if (allocation.plans.length > 0) {
      await pom.createReorderSuggestions(
        allocation.plans.map((plan) => toSuggestionRow(runId, plan))
      )
    }

    await pom.updateReplenishmentRuns({
      selector: { id: runId },
      data: {
        status: RunStatus.COMPLETED,
        finished_at: new Date(),
        counts_by_status: counts,
      },
    })

    return {
      run_id: runId,
      status: RunStatus.COMPLETED,
      counts_by_status: counts,
      suggestions: allocation.plans,
      suppressed_reason: null,
    }
  } catch (caught) {
    // The run is marked failed rather than left RUNNING forever. A row stuck
    // in `running` is indistinguishable from one still in progress.
    return await fail(
      caught instanceof Error ? caught.message : "Replenishment run failed"
    )
  }
}

/** Stock bought and not yet arrived, by item (PA-6). */
async function readOnOrder(
  pom: PomStore,
  itemIds: string[]
): Promise<Map<string, number>> {
  const orders = await pom.listPurchaseOrders(
    { status: ON_ORDER_STATUSES },
    { take: 5000 }
  )
  if (orders.length === 0) {
    return new Map()
  }

  const lines = await pom.listPurchaseOrderLineItems(
    {
      purchase_order_id: orders.map((order) => String(order.id)),
      inventory_item_id: itemIds,
    },
    { take: 20_000 }
  )

  const byItem = new Map<string, number>()
  for (const line of lines) {
    const itemId = String(line.inventory_item_id)
    // Outstanding, not ordered: a line 80% received has 20% still coming, and
    // counting the full order would keep an item from ever reordering.
    const outstanding =
      number(line.quantity_ordered) - number(line.quantity_received)
    if (outstanding > 0) {
      byItem.set(itemId, (byItem.get(itemId) ?? 0) + outstanding)
    }
  }
  return byItem
}

/** Stock promised to stores but not yet dispatched, by item (PA-7). */
async function readCommitted(
  pom: PomStore,
  itemIds: string[],
  warehouseId: string
): Promise<Map<string, number>> {
  const indents = await pom.listIndents(
    { status: COMMITTED_STATUSES, warehouse_location_id: warehouseId },
    { take: 5000 }
  )
  if (indents.length === 0) {
    return new Map()
  }

  const lines = await pom.listIndentLines(
    {
      indent_id: indents.map((indent) => String(indent.id)),
      inventory_item_id: itemIds,
    },
    { take: 20_000 }
  )

  const byItem = new Map<string, number>()
  for (const line of lines) {
    const itemId = String(line.inventory_item_id)
    const outstanding =
      number(line.quantity_approved ?? line.quantity_requested) -
      number(line.quantity_dispatched)
    if (outstanding > 0) {
      byItem.set(itemId, (byItem.get(itemId) ?? 0) + outstanding)
    }
  }
  return byItem
}

function toCandidate(mapping: Row, vendor: Row | undefined): SourcingCandidate {
  return {
    vendor_item_id: String(mapping.id),
    vendor_id: String(mapping.vendor_id),
    vendor_name: String(vendor?.name ?? mapping.vendor_id),
    vendor_status: String(vendor?.status ?? "active"),
    is_active: mapping.is_active !== false,
    is_preferred: mapping.is_preferred === true,
    priority_rank:
      mapping.priority_rank == null ? null : number(mapping.priority_rank),
    // `toMoney`, not `number`. This is the boundary where a bigNumber column
    // met a JS float and every downstream figure was already wrong before any
    // arithmetic ran.
    unit_price: mapping.unit_price == null ? null : toMoney(mapping.unit_price),
    lead_time_days:
      mapping.lead_time_days == null ? null : number(mapping.lead_time_days),
    vendor_lead_time_days: number(vendor?.lead_time_days, 7),
    lead_time_stddev_days:
      vendor?.lead_time_stddev_days == null
        ? null
        : number(vendor.lead_time_stddev_days),
    lead_time_observation_count: number(vendor?.lead_time_observation_count),
    contract_id: (mapping.contract_id as string | null) ?? null,
    contract_expires_at: null,
    reliability_score: null,
    min_order_quantity:
      mapping.min_order_quantity == null
        ? null
        : number(mapping.min_order_quantity),
    order_multiple:
      mapping.order_multiple == null ? null : number(mapping.order_multiple),
    case_pack_size:
      mapping.case_pack_size == null ? null : number(mapping.case_pack_size),
  }
}

function buildPlanInput(args: {
  rule: Row
  itemId: string
  locationId: string
  now: Date
  signal: {
    mean_daily_units: number
    std_dev_daily_units: number
    sample_days: number
    source: string
    is_reliable: boolean
  }
  level: InventoryLevelRow | undefined
  itemProfile: Row | undefined
  candidates: SourcingCandidate[]
  termsByVendor: Map<
    string,
    {
      order_calendar: Weekday[] | null
      fill_rate_bps: number | null
      min_order_value: number | null
    }
  >
  onOrder: number
  committed: number
  overrides: Row[]
}): PlanInput {
  const { rule, itemProfile } = args

  return {
    inventory_item_id: args.itemId,
    location_id: args.locationId,
    today: args.now,
    demand: args.signal,
    position: {
      on_hand: number(args.level?.stocked_quantity),
      reserved: number(args.level?.reserved_quantity),
      on_order: args.onOrder,
      committed: args.committed,
    },
    rule: {
      // The item profile's service level wins over the class default; both are
      // whole percentage points, never a probability.
      service_level_percent: number(itemProfile?.service_level_percent, 95),
      min_sample_days: number(rule.min_sample_days, 14),
      target_cycle_cover_days:
        rule.target_cycle_cover_days == null
          ? null
          : number(rule.target_cycle_cover_days),
      manual_rop: rule.manual_rop == null ? null : number(rule.manual_rop),
      max_quantity: rule.max_quantity == null ? null : number(rule.max_quantity),
      transit_days: 0,
    },
    profile: {
      shelf_life_cap: computeShelfLifeCap(itemProfile, args.signal.mean_daily_units),
      capacity_cap: null,
      case_pack_size: null,
      order_multiple: null,
    },
    candidates: args.candidates,
    // The flat fields stay null: the map below is authoritative, and the
    // planner consults it once the ladder has actually chosen a vendor.
    vendor_order_calendar: null,
    vendor_fill_rate_bps: null,
    vendor_min_order_value: null,
    vendor_terms_by_id: args.termsByVendor,
    scheduled_receipts: [],
    demand_overrides: args.overrides.map((override) => ({
      date_from: new Date(String(override.date_from)),
      date_to: new Date(String(override.date_to)),
      multiplier_bps:
        override.multiplier_bps == null ? null : number(override.multiplier_bps),
      absolute_delta:
        override.absolute_delta == null ? null : number(override.absolute_delta),
    })),
    budget_cap_units: null,
  }
}

/**
 * The most of this item that can be sold before it expires.
 *
 * Shelf life minus what the vendor consumes getting it here — that is what
 * `min_residual_shelf_life_days` is for. Without subtracting it the cap assumes
 * a full-life delivery, which no vendor provides, and the engine would order
 * roughly twice what is safe.
 */
function computeShelfLifeCap(
  itemProfile: Row | undefined,
  meanDailyDemand: number
): number | null {
  if (!itemProfile?.is_perishable || itemProfile.shelf_life_days == null) {
    return null
  }

  const usable =
    number(itemProfile.shelf_life_days) -
    number(itemProfile.min_residual_shelf_life_days)

  return usable > 0 ? Math.floor(usable * meanDailyDemand) : 0
}

/** Rates are stored in thousandths — an integer column truncates 0.4 to 0. */
const milli = (value: number): number => Math.round(value * 1000)

function toSuggestionRow(runId: string, plan: SuggestionPlan): Row {
  return {
    run_id: runId,
    inventory_item_id: plan.inventory_item_id,
    location_id: plan.location_id,
    status: plan.status,
    on_hand: Math.round(plan.on_hand),
    reserved: Math.round(plan.reserved),
    on_order: Math.round(plan.on_order),
    committed: Math.round(plan.committed),
    inventory_position: Math.round(plan.inventory_position),
    mean_daily_demand_milli: milli(plan.mean_daily_demand),
    demand_stddev_milli: milli(plan.demand_stddev),
    demand_source: plan.demand_source,
    sample_days: plan.sample_days,
    lead_time_days: Math.round(plan.lead_time_days),
    review_period_days: Math.round(plan.review_period_days),
    transit_days: Math.round(plan.transit_days),
    protection_period_days: Math.round(plan.protection_period_days),
    service_level_percent: 95,
    safety_stock: Math.round(plan.safety_stock),
    reorder_point: Math.round(plan.reorder_point),
    cycle_cover_days: Math.round(plan.cycle_cover_days),
    order_up_to: Math.round(plan.order_up_to),
    raw_quantity: Math.round(plan.raw_quantity),
    final_quantity:
      plan.final_quantity == null ? null : Math.round(plan.final_quantity),
    projected_depletion_date: plan.projected_depletion_date,
    latest_safe_order_date: plan.latest_safe_order_date,
    recommended_order_date: plan.recommended_order_date,
    is_overdue: plan.is_overdue,
    days_overdue: plan.days_overdue,
    vendor_id: plan.vendor_id,
    vendor_deciding_step: plan.vendor_deciding_step,
    unit_price: plan.unit_price,
    constraint_trail: plan.constraint_trail,
    exception_codes: plan.exception_codes,
    decision_basis: plan.decision_basis,
  }
}

/** Container key resolution, mirroring the stock ledger's factory. */
export function buildRunDeps(container: {
  resolve<T = unknown>(key: string): T
}): { pom: PomStore; inventory: InventoryStore } {
  return {
    pom: container.resolve<PomStore>("pom"),
    inventory: container.resolve<InventoryStore>(Modules.INVENTORY),
  }
}
