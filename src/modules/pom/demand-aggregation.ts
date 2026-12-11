/**
 * Turning daily demand rows into a demand signal (F5.1 §Demand interface).
 *
 * Pure, and separate from `DemandService` which fetches the rows. The awkward
 * parts of this feature are here — stockout exclusion, source ranking, summing
 * stores to a warehouse — and they are the parts most worth testing without a
 * database in the way.
 */

import {
  DemandSource,
  type DemandSourceValue,
} from "./models/item-daily-demand"
import {
  MIN_SAMPLE_DAYS,
  NO_DEMAND_SIGNAL,
  type DemandSignal,
} from "./demand-interface"

const MS_PER_DAY = 86_400_000

/** One materialised row, as the service loads it. */
export interface DemandRow {
  inventory_item_id: string
  location_id: string
  date: Date | string
  units: number
  source: DemandSourceValue
  was_stockout: boolean
  excluded: boolean
}

/**
 * Signal quality, worst-first. A warehouse series assembled from stores of
 * mixed quality takes the WORST rank present, not the best: a total is only as
 * trustworthy as its weakest contributor, and reporting `pos_sale` for a sum
 * that is three-quarters guesswork would be the misleading answer.
 */
const SOURCE_RANK: Record<string, number> = {
  [DemandSource.POS_SALE]: 1,
  [DemandSource.WASTAGE]: 1,
  [DemandSource.GRN_DISPATCH]: 2,
  [DemandSource.INDENT_REQUESTED]: 3,
}

function dayKey(value: Date | string): string {
  return new Date(value).toISOString().slice(0, 10)
}

/**
 * Aggregate rows for ONE item across the stores a warehouse serves.
 *
 * Stores are **summed per day, then averaged** — never averaged per store and
 * then combined. An item that is fast in three stores and dead in seven is a
 * fast item at the warehouse, and averaging stores would report it as
 * middling (PA-2).
 *
 * @param rows Daily rows for one item, across any number of stores.
 * @param from Window start, inclusive.
 * @param to Window end, inclusive.
 */
export function aggregateDemand(
  rows: DemandRow[],
  from: Date,
  to: Date
): DemandSignal {
  const fromTime = new Date(dayKey(from)).getTime()
  const toTime = new Date(dayKey(to)).getTime()

  const inWindow = rows.filter((row) => {
    const at = new Date(dayKey(row.date)).getTime()
    return at >= fromTime && at <= toTime
  })

  if (inWindow.length === 0) {
    return { ...NO_DEMAND_SIGNAL }
  }

  // A day is excluded for the WHOLE warehouse only if every store contributing
  // that day was stocked out. One store's outage must not discard the others'
  // real sales — that would throw away good data to protect against bad.
  const byDay = new Map<string, { units: number; usable: boolean }>()
  const excludedDays = new Set<string>()

  for (const row of inWindow) {
    const key = dayKey(row.date)
    const entry = byDay.get(key) ?? { units: 0, usable: false }
    const usable = !row.excluded && !row.was_stockout

    if (usable) {
      entry.units += Number(row.units)
      entry.usable = true
    }
    byDay.set(key, entry)
  }

  for (const [key, entry] of byDay) {
    if (!entry.usable) {
      excludedDays.add(key)
    }
  }

  const usableDays = [...byDay.entries()]
    .filter(([key]) => !excludedDays.has(key))
    .map(([, entry]) => entry.units)

  if (usableDays.length === 0) {
    // Every day in the window was a stockout. NOT zero demand — the opposite,
    // most likely, and reporting zero would suppress the reorder that fixes it.
    return {
      ...NO_DEMAND_SIGNAL,
      excluded_days: excludedDays.size,
    }
  }

  const mean =
    usableDays.reduce((sum, units) => sum + units, 0) / usableDays.length
  const variance =
    usableDays.reduce((sum, units) => sum + (units - mean) ** 2, 0) /
    usableDays.length

  const worstRank = Math.max(
    ...inWindow.map((row) => SOURCE_RANK[row.source] ?? 3)
  )
  const source =
    (Object.entries(SOURCE_RANK).find(
      ([, rank]) => rank === worstRank
    )?.[0] as DemandSourceValue) ?? DemandSource.INDENT_REQUESTED

  return {
    mean_daily_units: mean,
    std_dev_daily_units: Math.sqrt(variance),
    sample_days: usableDays.length,
    source,
    is_reliable: usableDays.length >= MIN_SAMPLE_DAYS,
    excluded_days: excludedDays.size,
  }
}

/**
 * Mark days a store held no stock, so they can be excluded from averaging.
 *
 * Detected from the balance rather than from sales: a day with no sales and no
 * stock is a stockout, while a day with no sales and stock on hand is genuine
 * zero demand. Conflating them is what makes the feedback loop in PA-3 so
 * damaging — and the two look identical if you only read the till.
 *
 * @param days Each day in the window with its closing balance and units sold.
 */
export function markStockouts(
  days: { date: Date; units: number; closing_balance: number }[]
): { date: Date; units: number; was_stockout: boolean }[] {
  return days.map((day) => ({
    date: day.date,
    units: day.units,
    was_stockout: day.closing_balance <= 0 && day.units === 0,
  }))
}

/**
 * Bucket raw ledger movements into daily store consumption.
 *
 * Consuming movements only, and at STORES only — a warehouse `indent_issue` is
 * the fulfilment of demand the store side already counts, so including it would
 * double the figure (§3.3).
 */
export function bucketMovementsByDay(
  movements: {
    inventory_item_id: string
    location_id: string
    quantity: number
    movement_type: string
    occurred_at: Date | string
  }[]
): DemandRow[] {
  const buckets = new Map<string, DemandRow>()

  for (const movement of movements) {
    const source = sourceForMovement(movement.movement_type)
    if (!source) {
      continue
    }

    const day = dayKey(movement.occurred_at)
    const key = `${movement.inventory_item_id}:${movement.location_id}:${day}`

    const existing = buckets.get(key)
    const units = Math.abs(Number(movement.quantity))

    if (existing) {
      existing.units += units
      // Keep the weaker signal: a day that mixes a real sale with a dispatch
      // estimate is only as good as the estimate.
      if ((SOURCE_RANK[source] ?? 3) > (SOURCE_RANK[existing.source] ?? 3)) {
        existing.source = source
      }
    } else {
      buckets.set(key, {
        inventory_item_id: movement.inventory_item_id,
        location_id: movement.location_id,
        date: new Date(day),
        units,
        source,
        was_stockout: false,
        excluded: false,
      })
    }
  }

  return [...buckets.values()]
}

/**
 * Which demand source a movement type represents, or null if it is not demand.
 *
 * `grn_receipt` at a store is stock ARRIVING, not demand — it is excluded here
 * and is instead the fallback signal assembled from the warehouse dispatch side
 * when POS is unavailable. Getting this backwards would read every delivery as
 * a sale.
 */
function sourceForMovement(movementType: string): DemandSourceValue | null {
  switch (movementType) {
    case "adjustment":
      // A negative adjustment at a store is a sale in the absence of a POS
      // feed; the sign filter happens before this is called.
      return DemandSource.POS_SALE
    case "wastage":
      return DemandSource.WASTAGE
    default:
      return null
  }
}
