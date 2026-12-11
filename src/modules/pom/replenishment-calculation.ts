/**
 * The replenishment arithmetic (F5.1 §4) — pure, so it can be argued with.
 *
 * **Why none of this touches the database.** Every number here is contestable:
 * a buyer will ask why the engine ordered 340 and not 200, and the only useful
 * answer walks the same steps in the same order. Keeping the arithmetic free of
 * I/O means the explanation and the decision are the same code, so they cannot
 * drift — and it means the disagreement can be settled by a test rather than by
 * a database.
 *
 * Spec §4 exists because revision 1 left four terms ambiguous enough to produce
 * a plausible engine computing the wrong number. The definitions below are those
 * settled ones; where the FRD and the spec disagree, the spec won and the reason
 * is recorded at the point of difference.
 */

/**
 * Standard normal quantiles for the service levels anyone actually sets.
 *
 * A table rather than an inverse-erf implementation: service levels are chosen
 * from a small set of business conventions, and a closed-form approximation
 * would add a second source of error to defend for values nobody uses. Between
 * tabulated points we interpolate, which is accurate enough — the input is a
 * policy choice, not a measurement.
 */
const Z_TABLE: [percent: number, z: number][] = [
  [50, 0],
  [75, 0.674],
  [80, 0.842],
  [85, 1.036],
  [90, 1.282],
  [95, 1.645],
  [97, 1.881],
  [98, 2.054],
  [99, 2.326],
  [99.5, 2.576],
  [99.9, 3.09],
]

/**
 * The safety factor for a service level in WHOLE PERCENTAGE POINTS (95 = 95%).
 *
 * The unit is in the name because `service_level_percent` maps to an integer
 * column: a probability of 0.95 would truncate to 0 and silently produce a
 * safety stock of nothing, which is indistinguishable from a working engine
 * until the shelves are empty.
 */
export function zScore(servicePercent: number): number {
  if (servicePercent <= Z_TABLE[0][0]) {
    // Below the median, safety stock is a deliberate short. Clamping at zero
    // rather than going negative: a negative buffer would subtract from the
    // reorder point and delay ordering, which no service level should ever mean.
    return 0
  }

  const last = Z_TABLE[Z_TABLE.length - 1]
  if (servicePercent >= last[0]) {
    return last[1]
  }

  for (let index = 1; index < Z_TABLE.length; index++) {
    const [upperPercent, upperZ] = Z_TABLE[index]
    if (servicePercent <= upperPercent) {
      const [lowerPercent, lowerZ] = Z_TABLE[index - 1]
      const ratio = (servicePercent - lowerPercent) / (upperPercent - lowerPercent)
      return lowerZ + ratio * (upperZ - lowerZ)
    }
  }

  return last[1]
}

export interface PositionInput {
  on_hand: number
  reserved: number
  /** Only `submitted` and `partially_received` PO lines count (PA-6). */
  on_order: number
  /** Approved indents not yet dispatched (PA-7). */
  committed: number
}

/**
 * What is really available to meet future demand (§4.1).
 *
 * On-hand alone is the number that makes an engine order twice: goods already
 * on their way have not arrived, but they will, and ordering as though they
 * will not is how a shortage becomes a surplus one lead time later.
 */
export function inventoryPosition(input: PositionInput): number {
  return input.on_hand - input.reserved + input.on_order - input.committed
}

export interface ProtectionInput {
  /** Lead time in days. */
  lead_time_days: number
  /** Review period — how long until the engine could next react. */
  review_period_days: number
  /** Transit//goods-in handling days. */
  transit_days: number
}

/** `P = L + R + T` (§4.2). */
export function protectionPeriod(input: ProtectionInput): number {
  return input.lead_time_days + input.review_period_days + input.transit_days
}

export interface SafetyStockInput {
  protection_period_days: number
  /** Mean daily demand, `d̄`. */
  mean_daily_demand: number
  /** Standard deviation of daily demand, `σ_d`. */
  demand_stddev: number
  /** Standard deviation of lead time IN DAYS, `σ_L` (§3.2). */
  lead_time_stddev_days: number
  service_level_percent: number
}

export interface SafetyStockResult {
  /** `σ_P` — combined demand and lead-time variability over the period. */
  sigma_p: number
  safety_stock: number
  z: number
}

/**
 * `σ_P = sqrt(P × σ_d² + d̄² × σ_L²)`, `SS = z × σ_P` (§4.2).
 *
 * Both terms are needed. Demand variability alone understates the risk for a
 * vendor who is erratic about dates, and lead-time variability alone understates
 * it for a product that sells in bursts. An engine carrying only one of them
 * looks calibrated right up until it meets the other kind of item.
 */
export function safetyStock(input: SafetyStockInput): SafetyStockResult {
  const {
    protection_period_days: period,
    mean_daily_demand: mean,
    demand_stddev: sigmaD,
    lead_time_stddev_days: sigmaL,
    service_level_percent: service,
  } = input

  const variance = period * sigmaD * sigmaD + mean * mean * sigmaL * sigmaL
  const sigmaP = Math.sqrt(Math.max(0, variance))
  const z = zScore(service)

  return { sigma_p: sigmaP, safety_stock: z * sigmaP, z }
}

/** `ROP = d̄ × P + SS` (§4.2) — the level at which ordering must start. */
export function reorderPoint(
  meanDailyDemand: number,
  protectionPeriodDays: number,
  safetyStockUnits: number
): number {
  return meanDailyDemand * protectionPeriodDays + safetyStockUnits
}

/** Floor for target cycle cover `C`, in days (§4.3). */
export const MIN_CYCLE_COVER_DAYS = 7

/**
 * How much to buy for the cycle ahead, floored at a week (§4.3).
 *
 * The floor is the whole point. A vendor with no order calendar falls back to
 * the run frequency — typically one day — and at `C ≈ 0` the order-up-to level
 * collapses onto the reorder point, so `Q_raw ≈ 0` at the moment of trigger and
 * the MOQ silently decides every quantity the system ever orders.
 */
export function cycleCoverDays(vendorOrderCycleDays: number | null): number {
  return Math.max(MIN_CYCLE_COVER_DAYS, vendorOrderCycleDays ?? 0)
}

export interface OrderQuantityInput {
  mean_daily_demand: number
  protection_period_days: number
  cycle_cover_days: number
  safety_stock: number
  inventory_position: number
  /**
   * An absolute cap, NOT the target (§4.3). The target is computed — a stored
   * level cannot respond to demand or lead time, which is the reason this
   * feature exists at all.
   */
  max_quantity: number | null
  /** Only used to report `max_below_reorder_point`. */
  reorder_point: number
}

export interface OrderQuantityResult {
  /** `S` — the level the position should be brought up to. */
  order_up_to: number
  /** `S` after the cap, which is what the quantity is actually derived from. */
  capped_target: number
  /** `Q_raw`, floored at zero. */
  raw_quantity: number
  /**
   * Configuration faults found while computing. Not thrown: the run must
   * continue and report, or one bad rule stops every other item being ordered.
   */
  exceptions: string[]
}

/**
 * `S = d̄ × (P + C) + SS`, then `Q_raw = max(0, min(S, max) − position)` (§4.3).
 *
 * `R` appears in `P` and again via `C` without double-counting: `P` sizes the
 * RISK window — what might happen before you can next react — and `C` sizes the
 * ORDER — how much to buy for the cycle ahead. They answer different questions
 * about the same interval.
 */
export function orderQuantity(input: OrderQuantityInput): OrderQuantityResult {
  const {
    mean_daily_demand: mean,
    protection_period_days: period,
    cycle_cover_days: cover,
    safety_stock: safety,
    inventory_position: position,
    max_quantity: cap,
    reorder_point: rop,
  } = input

  const exceptions: string[] = []
  const orderUpTo = mean * (period + cover) + safety

  // A cap below the trigger means the item will reorder forever and never be
  // filled. Absorbing that silently would under-stock it indefinitely while the
  // run reported that it had acted — the worst of both, because it looks fine.
  if (cap !== null && cap < rop) {
    exceptions.push("max_below_reorder_point")
  }

  const cappedTarget = cap !== null ? Math.min(orderUpTo, cap) : orderUpTo

  return {
    order_up_to: orderUpTo,
    capped_target: cappedTarget,
    raw_quantity: Math.max(0, cappedTarget - position),
    exceptions,
  }
}

export interface TriggerInput {
  inventory_position: number
  reorder_point: number
}

/** Whether the item needs ordering at all (§4.2). */
export function shouldReorder(input: TriggerInput): boolean {
  return input.inventory_position < input.reorder_point
}

export interface ReplenishmentInput
  extends ProtectionInput,
    PositionInput,
    Omit<SafetyStockInput, "protection_period_days"> {
  max_quantity: number | null
  /** Null when the vendor has no order calendar (§3.7). */
  vendor_order_cycle_days: number | null
  /** Below the minimum, `σ_L` is not trustworthy and the line is flagged. */
  lead_time_observation_count: number
}

export interface ReplenishmentResult {
  inventory_position: number
  protection_period_days: number
  sigma_p: number
  safety_stock: number
  reorder_point: number
  cycle_cover_days: number
  order_up_to: number
  capped_target: number
  raw_quantity: number
  should_reorder: boolean
  exceptions: string[]
}

/** Below this, `σ_L` is a guess rather than a measurement (PA-10). */
export const MIN_LEAD_TIME_OBSERVATIONS = 5

/**
 * The whole calculation in one call, with every intermediate kept.
 *
 * The intermediates are returned rather than discarded because they ARE the
 * explanation. A suggestion that shows only a quantity cannot be checked by the
 * person approving it, and an unauditable number gets rubber-stamped or
 * overridden — both of which defeat the engine.
 */
export function calculateReplenishment(
  input: ReplenishmentInput
): ReplenishmentResult {
  const exceptions: string[] = []

  const period = protectionPeriod(input)

  if (input.lead_time_observation_count < MIN_LEAD_TIME_OBSERVATIONS) {
    // Reported, not corrected. The caller supplies a pessimistic σ_L in this
    // case; the flag tells the buyer the buffer is assumed rather than measured.
    exceptions.push("lead_time_unproven")
  }

  const { sigma_p, safety_stock } = safetyStock({
    ...input,
    protection_period_days: period,
  })

  const position = inventoryPosition(input)
  const rop = reorderPoint(input.mean_daily_demand, period, safety_stock)
  const cover = cycleCoverDays(input.vendor_order_cycle_days)

  const quantity = orderQuantity({
    mean_daily_demand: input.mean_daily_demand,
    protection_period_days: period,
    cycle_cover_days: cover,
    safety_stock,
    inventory_position: position,
    max_quantity: input.max_quantity,
    reorder_point: rop,
  })

  return {
    inventory_position: position,
    protection_period_days: period,
    sigma_p,
    safety_stock,
    reorder_point: rop,
    cycle_cover_days: cover,
    order_up_to: quantity.order_up_to,
    capped_target: quantity.capped_target,
    raw_quantity: quantity.raw_quantity,
    should_reorder: shouldReorder({
      inventory_position: position,
      reorder_point: rop,
    }),
    exceptions: [...exceptions, ...quantity.exceptions],
  }
}
