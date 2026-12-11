import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"

/**
 * Reorder suggestions — read from what a run decided (F5.1 §3.9, FR-39).
 *
 * **This used to compute suggestions on request, and no longer does.** F4.1's
 * threshold engine ran live on every call, which meant the answer changed
 * between one person looking and the next as stock moved and lead times were
 * re-measured. A buyer asked why they approved 480 units last Tuesday could not
 * be shown last Tuesday's numbers, because nothing had kept them.
 *
 * Now it reads `reorder_suggestion` rows written by a replenishment run. The
 * numbers are whatever the engine concluded at the moment it ran, and they stay
 * that way.
 *
 * **Cutover note (spec H-5).** Two engines briefly existed with opposite
 * meanings for `reorder_rule.max_quantity` — F4.1 treated it as the order-up-to
 * target, F5.1 computes the target and treats the field as a ceiling. F5.1's
 * reading wins, `reorder-engine.ts` is retired with this change, and the rules
 * screen's label changes from "Order up to" to "Maximum" in step.
 *
 * READ-ONLY, deliberately. There is no POST: raising orders goes through
 * `/admin/replenishment-runs/create-orders`, which requires a human to have
 * approved each basket.
 */

const QuerySchema = z.object({
  location_id: z.string().optional(),
  inventory_item_id: z.string().optional(),
  /** A specific run; omitted means the most recent one per location. */
  run_id: z.string().optional(),
  /**
   * Include rows the engine decided against. Off by default so the endpoint
   * answers "what should I order?" — but available, because `no_vendor` and
   * `insufficient_history` are problems someone has to see (EC-4, EC-5).
   */
  include_skipped: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  limit: z.coerce.number().positive().max(1000).optional().default(200),
})

/** Statuses that represent something to act on. */
const ACTIONABLE = ["ok", "exception"]

/**
 * Purchase-order statuses where the need is answered but not yet met.
 *
 * `delivered` and `closed` are excluded because the stock has landed — the
 * suggestion should disappear, not linger as history. `cancelled` is excluded
 * because a dead order leaves the need exactly as it was, so the row must
 * revert to "needs ordering" rather than keep pointing at it.
 */
const OPEN_ORDER_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "in_progress",
  "partially_delivered",
]

interface Fulfilment {
  /** Machine-readable stage, for filtering and sorting. */
  state:
    | "unordered"
    | "draft"
    | "awaiting_approval"
    | "awaiting_receipt"
    | "partial"
  /** What the row says. */
  label: string
  purchase_order_id: string | null
  po_number: string | null
  expected_delivery_date: string | null
  quantity_ordered: number | null
  quantity_received: number | null
  /**
   * The order arrives after the stock runs out.
   *
   * The case the whole tracker earns its keep for: an approved order that
   * cannot arrive in time is invisible today, because submitting it lifted the
   * position and removed the row.
   */
  is_late: boolean
  days_late: number
  /** A person has looked at the shortfall and chosen to live with it. */
  late_accepted: boolean
}

/**
 * Where the response to this suggestion has got to.
 *
 * Derived on read rather than stored. A stored stage drifts the moment someone
 * changes a purchase order outside this flow, and the engine already
 * recomputes everything else each run for the same reason.
 */
function describeFulfilment(
  open:
    | {
        purchase_order_id: string
        po_number: string
        po_status: string
        expected_delivery_date: string | null
        quantity_ordered: number
        quantity_received: number
        late_accepted: boolean
      }
    | undefined,
  depletionDate: string | null
): Fulfilment {
  const empty: Fulfilment = {
    state: "unordered",
    label: "Needs ordering",
    purchase_order_id: null,
    po_number: null,
    expected_delivery_date: null,
    quantity_ordered: null,
    quantity_received: null,
    is_late: false,
    days_late: 0,
    late_accepted: false,
  }

  if (!open) {
    return empty
  }

  // Late is measured against DEPLETION, not against today: an order past its
  // promised date is only a problem if it misses the moment stock runs out.
  let isLate = false
  let daysLate = 0
  if (open.expected_delivery_date && depletionDate) {
    const arrives = new Date(open.expected_delivery_date).getTime()
    const depletes = new Date(depletionDate).getTime()
    if (arrives > depletes) {
      // Still LATE — the arithmetic does not change — but no longer something
      // to decide, because somebody already decided it. Suppressing the
      // escalation is the whole point of accepting: a warning that cannot be
      // cleared is one people learn to ignore.
      isLate = !open.late_accepted
      daysLate = Math.ceil((arrives - depletes) / 86_400_000)
    }
  }

  const base = {
    purchase_order_id: open.purchase_order_id,
    po_number: open.po_number,
    expected_delivery_date: open.expected_delivery_date,
    quantity_ordered: open.quantity_ordered,
    quantity_received: open.quantity_received,
    is_late: isLate,
    days_late: daysLate,
    late_accepted: open.late_accepted,
  }

  switch (open.po_status) {
    case "draft":
      // Still counted as unordered by the engine, deliberately — a draft is
      // not a commitment to a vendor — so the row keeps showing its quantity.
      return { ...base, state: "draft", label: "Draft created" }
    case "submitted":
      return { ...base, state: "awaiting_approval", label: "Sent for approval" }
    case "partially_delivered":
      return {
        ...base,
        state: "partial",
        label: `${open.quantity_received} of ${open.quantity_ordered} received`,
      }
    default:
      // approved and in_progress: with the vendor, nothing more to do here.
      return { ...base, state: "awaiting_receipt", label: "Awaiting receipt" }
  }
}

type Row = Record<string, unknown>

const number = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * @route GET /admin/reorder-suggestions
 * @description What the latest replenishment run concluded.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = QuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { location_id, inventory_item_id, run_id, include_skipped, limit } =
    parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  // Which run's numbers to show. Named explicitly when asked for; otherwise the
  // most recent COMPLETED run per location — a failed or in-flight run holds a
  // partial picture, and showing half a run as though it were the answer is
  // worse than showing the previous complete one.
  let runIds: string[]

  if (run_id) {
    runIds = [run_id]
  } else {
    const runFilters: Row = { status: "completed" }
    if (location_id) {
      runFilters.location_id = location_id
    }

    const runs = (await pom.listReplenishmentRuns(runFilters, {
      take: 200,
      order: { started_at: "DESC" },
    })) as Row[]

    // One run per location: the newest, since the list is already sorted.
    const newestByLocation = new Map<string, string>()
    for (const run of runs) {
      const key = String(run.location_id)
      if (!newestByLocation.has(key)) {
        newestByLocation.set(key, String(run.id))
      }
    }
    runIds = [...newestByLocation.values()]
  }

  if (runIds.length === 0) {
    // No run has completed yet. An empty list with the reason attached, rather
    // than an empty list that looks like "nothing needs ordering".
    return res.json({
      suggestions: [],
      count: 0,
      run_ids: [],
      message:
        "No replenishment run has completed yet. Run one from Purchase Orders → Generate from Demand.",
    })
  }

  const filters: Row = { run_id: runIds }
  if (inventory_item_id) {
    filters.inventory_item_id = inventory_item_id
  }
  if (location_id) {
    filters.location_id = location_id
  }

  const rows = (await pom.listReorderSuggestions(filters, {
    take: limit,
  })) as Row[]

  /*
   * Candidates, not yet the visible set.
   *
   * A row with an open order against it stays on screen even once the engine
   * says `not_required` — submitting a purchase order lifts the position, and
   * dropping the row there is what made an in-flight order invisible. Which
   * rows those are is only known after the lookup below, so the filter is
   * applied afterwards.
   */
  const candidates = include_skipped
    ? rows
    : rows.filter(
        (row) =>
          ACTIONABLE.includes(String(row.status)) ||
          String(row.status) === "not_required"
      )

  /*
   * The open order covering each item, and how far it has got.
   *
   * A suggestion answers "does this need ordering". It could not answer "and
   * what happened next" — so the moment a purchase order was submitted the
   * position rose, the engine reported `not_required`, and the row vanished
   * from the screen. That is arithmetically right and operationally wrong: the
   * item disappears exactly when it becomes interesting, with goods committed
   * but not arrived and nothing surfacing a late vendor until stock runs out.
   *
   * Every OPEN status is covered, not just `draft`, so the row can report its
   * stage rather than blink out at the first one. `delivered`, `closed` and
   * `cancelled` are excluded: the first two mean the need is met and the row
   * should go, and a cancelled order leaves the need exactly as it was.
   */
  const itemIds = [...new Set(candidates.map((row) => String(row.inventory_item_id)))]

  interface OpenOrder {
    purchase_order_id: string
    po_number: string
    po_status: string
    expected_delivery_date: string | null
    quantity_ordered: number
    quantity_received: number
    late_accepted: boolean
  }

  const orderByItem = new Map<string, OpenOrder>()

  if (itemIds.length) {
    const openOrders = await pom.listPurchaseOrders({
      status: OPEN_ORDER_STATUSES,
    })
    const orderById = new Map(openOrders.map((order) => [order.id, order]))
    const openIds = openOrders.map((order) => order.id as string)

    if (openIds.length) {
      const openLines = await pom.listPurchaseOrderLineItems({
        purchase_order_id: openIds,
        inventory_item_id: itemIds,
      })
      for (const line of openLines) {
        const itemId = String(line.inventory_item_id ?? "")
        if (!itemId || orderByItem.has(itemId)) {
          continue
        }
        const order = orderById.get(String(line.purchase_order_id))
        if (!order) {
          continue
        }
        orderByItem.set(itemId, {
          purchase_order_id: String(order.id),
          po_number: String(order.po_number ?? ""),
          po_status: String(order.status ?? ""),
          expected_delivery_date: order.expected_delivery_date
            ? new Date(String(order.expected_delivery_date)).toISOString()
            : null,
          // Recorded on the ORDER, not the suggestion: a replenishment run
          // creates suggestion rows rather than updating them, so anything
          // stored there is gone by the next run.
          late_accepted: Boolean(
            (order.metadata as Record<string, unknown> | null)?.late_accepted
          ),
          quantity_ordered: number(line.quantity_ordered),
          quantity_received: number(line.quantity_received),
        })
      }
    }
  }

  const enriched = candidates.map((row) => {
    const suggestion = toSuggestion(row)
    const open = orderByItem.get(String(row.inventory_item_id))
    return {
      ...suggestion,
      // The engine's own verdict, kept alongside so the filter below can read
      // it without depending on the reshaped object's typing.
      engine_status: String(row.status),
      purchase_order_id:
        suggestion.purchase_order_id ?? open?.purchase_order_id ?? null,
      fulfilment: describeFulfilment(
        open,
        row.projected_depletion_date
          ? String(row.projected_depletion_date)
          : null
      ),
    }
  })

  /*
   * A `not_required` row earns its place only by having an open order.
   *
   * Without this every quiet item would appear, which is the opposite of what
   * this screen is for — it answers "what needs attention", and an item with
   * ample stock and no order needs none.
   */
  const visible = include_skipped
    ? enriched
    : enriched.filter(
        (suggestion) =>
          ACTIONABLE.includes(String(suggestion.engine_status)) ||
          suggestion.fulfilment.state !== "unordered"
      )

  res.json({
    suggestions: visible,
    count: visible.length,
    run_ids: runIds,
  })
}

/**
 * Reshape a persisted row for the screen.
 *
 * The stored demand rate is in thousandths — an integer column truncates 0.4 to
 * zero — so it is converted back here rather than in the UI, where every caller
 * would have to remember.
 */
function toSuggestion(row: Row): Record<string, unknown> {
  return {
    id: row.id,
    run_id: row.run_id,
    inventory_item_id: row.inventory_item_id,
    location_id: row.location_id,
    status: row.status,
    outcome: row.outcome,

    on_hand: number(row.on_hand),
    reserved: number(row.reserved),
    on_order: number(row.on_order),
    committed: number(row.committed),
    inventory_position: number(row.inventory_position),

    consumption_rate_per_day: number(row.mean_daily_demand_milli) / 1000,
    demand_stddev_per_day: number(row.demand_stddev_milli) / 1000,
    demand_source: row.demand_source,
    sample_days: number(row.sample_days),

    lead_time_days: number(row.lead_time_days),
    review_period_days: number(row.review_period_days),
    protection_period_days: number(row.protection_period_days),
    safety_stock: number(row.safety_stock),
    reorder_point: number(row.reorder_point),
    cycle_cover_days: number(row.cycle_cover_days),
    order_up_to: number(row.order_up_to),

    suggested_quantity: row.final_quantity == null ? null : number(row.final_quantity),
    should_order: ACTIONABLE.includes(String(row.status)),

    projected_depletion_date: row.projected_depletion_date,
    latest_safe_order_date: row.latest_safe_order_date,
    recommended_order_date: row.recommended_order_date,
    is_overdue: row.is_overdue === true,
    days_overdue: number(row.days_overdue),
    /*
     * The order already raised against this suggestion, if any.
     *
     * A DRAFT purchase order deliberately does not reduce the position — a
     * draft is not a commitment to a vendor — so the suggestion correctly
     * persists after a buyer acts on it. Without surfacing this, the screen
     * gave no sign the order existed and read as though the click had done
     * nothing.
     */
    purchase_order_id: row.purchase_order_id
      ? String(row.purchase_order_id)
      : null,

    vendor_id: row.vendor_id,
    vendor_deciding_step: row.vendor_deciding_step,
    unit_price: row.unit_price == null ? null : number(row.unit_price),

    constraint_trail: row.constraint_trail ?? [],
    exception_codes: row.exception_codes ?? [],
    decision_basis: row.decision_basis ?? {},

    created_at: row.created_at,
  }
}
