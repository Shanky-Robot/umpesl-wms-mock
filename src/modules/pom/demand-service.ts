/**
 * The trailing-average implementation of the demand interface (F5.1 Phase 1).
 *
 * **This is the piece F5.2 replaces.** Everything above it consumes
 * `DemandSignal` and nothing else, so swapping a forecast in behind this class
 * changes no calculation, no constraint and no screen. That is the whole point
 * of specifying the interface before building either side.
 *
 * The I/O half only. All the reasoning — stockout exclusion, source ranking,
 * summing stores — lives in `demand-aggregation.ts`, which is pure and
 * exhaustively tested. This class fetches rows and delegates.
 */

import {
  aggregateDemand,
  bucketMovementsByDay,
  markStockouts,
  type DemandRow,
} from "./demand-aggregation"
import {
  demandKey,
  NO_DEMAND_SIGNAL,
  type DemandProvider,
  type DemandQuery,
  type DemandSignal,
} from "./demand-interface"
import { LocationType } from "./models/location-profile"
import { MovementType } from "./models/stock-movement"

const MS_PER_DAY = 86_400_000

/** UTC midnight at the start of the given day. */
function startOfDay(value: Date): Date {
  return new Date(`${new Date(value).toISOString().slice(0, 10)}T00:00:00.000Z`)
}

/** The last instant of the given day, so a same-day row is included. */
function endOfDay(value: Date): Date {
  return new Date(`${new Date(value).toISOString().slice(0, 10)}T23:59:59.999Z`)
}

/** The POM service methods this needs. Narrow, so the dependency is legible. */
interface DemandStore {
  listItemDailyDemands(
    filters: Record<string, unknown>,
    config?: Record<string, unknown>
  ): Promise<Record<string, unknown>[]>
  createItemDailyDemands(data: unknown): Promise<unknown>
  deleteItemDailyDemands(ids: string[]): Promise<unknown>
  listLocationProfiles(
    filters: Record<string, unknown>
  ): Promise<Record<string, unknown>[]>
  listStockMovements(
    filters: Record<string, unknown>,
    config?: Record<string, unknown>
  ): Promise<Record<string, unknown>[]>
}

export class DemandService implements DemandProvider {
  private readonly pom: DemandStore

  constructor({ pom }: { pom: DemandStore }) {
    this.pom = pom
  }

  /**
   * Demand for one item at one warehouse.
   *
   * Convenience over {@link getDemandBatch}; a replenishment run should use the
   * batch form, since the per-item shape would issue thousands of queries
   * against the 10k-candidate budget (NFR-3).
   */
  async getDemand(query: DemandQuery): Promise<DemandSignal> {
    const batch = await this.getDemandBatch([query])
    return (
      batch.get(demandKey(query.inventory_item_id, query.location_id)) ?? {
        ...NO_DEMAND_SIGNAL,
      }
    )
  }

  /**
   * Demand for many item-warehouse pairs in a fixed number of queries.
   *
   * @param queries All must share a window; a run evaluates one date range.
   */
  async getDemandBatch(
    queries: DemandQuery[]
  ): Promise<Map<string, DemandSignal>> {
    const result = new Map<string, DemandSignal>()
    if (queries.length === 0) {
      return result
    }

    // Normalised to day boundaries before querying. `item_daily_demand.date`
    // is stored at UTC midnight, so a window starting mid-afternoon would
    // exclude that whole day's row — the aggregation compares day keys and the
    // database compares timestamps, and the two disagreed by one day.
    const from = startOfDay(queries[0].from_date)
    const to = endOfDay(queries[0].to_date)
    const warehouseIds = [...new Set(queries.map((q) => q.location_id))]
    const itemIds = [...new Set(queries.map((q) => q.inventory_item_id))]

    const storesByWarehouse = await this.resolveServedStores(warehouseIds)

    const allStores = [...new Set([...storesByWarehouse.values()].flat())]

    // Store series and warehouse-level wastage are different reads: the first
    // is demand the stores saw, the second is stock the warehouse lost that
    // belongs to no store (§3.3).
    const [storeRows, warehouseWastage] = await Promise.all([
      allStores.length
        ? this.pom.listItemDailyDemands({
            inventory_item_id: itemIds,
            location_id: allStores,
            date: { $gte: from, $lte: to },
          })
        : Promise.resolve([]),
      this.pom.listStockMovements({
        inventory_item_id: itemIds,
        location_id: warehouseIds,
        movement_type: MovementType.WASTAGE,
        occurred_at: { $gte: from, $lte: to },
      }),
    ])

    const rowsByItem = new Map<string, DemandRow[]>()
    for (const raw of storeRows) {
      const row: DemandRow = {
        inventory_item_id: raw.inventory_item_id as string,
        location_id: raw.location_id as string,
        date: raw.date as Date,
        units: Number(raw.units),
        source: raw.source as DemandRow["source"],
        was_stockout: Boolean(raw.was_stockout),
        excluded: Boolean(raw.excluded),
      }
      const key = row.inventory_item_id
      rowsByItem.set(key, [...(rowsByItem.get(key) ?? []), row])
    }

    // Warehouse wastage joins the same series: binned stock still has to be
    // replaced (EC-13), and excluding it would under-order exactly the items
    // that spoil in the warehouse.
    for (const row of bucketMovementsByDay(
      warehouseWastage.map((m) => ({
        inventory_item_id: m.inventory_item_id as string,
        location_id: m.location_id as string,
        quantity: Number(m.quantity),
        movement_type: m.movement_type as string,
        occurred_at: m.occurred_at as Date,
      }))
    )) {
      const key = row.inventory_item_id
      rowsByItem.set(key, [...(rowsByItem.get(key) ?? []), row])
    }

    for (const query of queries) {
      const stores = storesByWarehouse.get(query.location_id) ?? []
      const relevant = (rowsByItem.get(query.inventory_item_id) ?? []).filter(
        (row) =>
          stores.includes(row.location_id) || row.location_id === query.location_id
      )

      result.set(
        demandKey(query.inventory_item_id, query.location_id),
        aggregateDemand(relevant, query.from_date, query.to_date)
      )
    }

    return result
  }

  /**
   * Which stores each warehouse supplies.
   *
   * Read from `location_profile.parent_location_id` — the store declares its
   * supplying warehouse, so the relationship has one owner. A warehouse with no
   * stores yields an empty list and its items resolve to `no_demand`, which is
   * reported as a status rather than an omission (§3.3).
   */
  private async resolveServedStores(
    warehouseIds: string[]
  ): Promise<Map<string, string[]>> {
    const stores = await this.pom.listLocationProfiles({
      location_type: LocationType.STORE,
      parent_location_id: warehouseIds,
    })

    const byWarehouse = new Map<string, string[]>(
      warehouseIds.map((id) => [id, []])
    )

    for (const store of stores) {
      const parent = store.parent_location_id as string
      byWarehouse.set(parent, [
        ...(byWarehouse.get(parent) ?? []),
        store.stock_location_id as string,
      ])
    }

    return byWarehouse
  }

  /**
   * Rebuild `item_daily_demand` for a store from the ledger.
   *
   * The table is a projection, not a source (PA-27) — this is what makes that
   * true rather than aspirational. Safe to re-run: it is a rebuild, so a failed
   * pass is repeatable rather than destructive.
   *
   * Stockout marking needs the closing balance per day, which the ledger gives
   * by running a balance backwards from today.
   *
   * @param storeId Store to rebuild. Warehouses are not projected — their
   * consumption is their stores' demand plus wastage, read live.
   */
  async rebuildStoreDemand(
    storeId: string,
    from: Date,
    to: Date,
    currentBalances: Map<string, number>
  ): Promise<number> {
    const movements = await this.pom.listStockMovements({
      location_id: storeId,
      occurred_at: { $gte: from, $lte: to },
    })

    const consumption = bucketMovementsByDay(
      movements
        .filter((m) => {
          // Sales arrive as negative adjustments; a positive one is a stock
          // correction upward and is not demand.
          if (m.movement_type === MovementType.ADJUSTMENT) {
            return Number(m.quantity) < 0
          }
          return m.movement_type === MovementType.WASTAGE
        })
        .map((m) => ({
          inventory_item_id: m.inventory_item_id as string,
          location_id: m.location_id as string,
          quantity: Number(m.quantity),
          movement_type: m.movement_type as string,
          occurred_at: m.occurred_at as Date,
        }))
    )

    // Walk the balance backwards to recover what was on hand each evening.
    const balanceByItemDay = this.replayBalances(movements, currentBalances, to)

    const withStockouts = markStockouts(
      consumption.map((row) => ({
        date: new Date(row.date),
        units: row.units,
        closing_balance:
          balanceByItemDay.get(
            `${row.inventory_item_id}:${new Date(row.date)
              .toISOString()
              .slice(0, 10)}`
          ) ?? 0,
      }))
    )

    // Idempotent: clear the window before writing it. A rebuild that appended
    // would double every rate on the second run, and the table is explicitly a
    // projection that must be safe to regenerate (PA-27).
    const stale = await this.pom.listItemDailyDemands({
      location_id: storeId,
      date: { $gte: from, $lte: to },
    })
    if (stale.length) {
      await this.pom.deleteItemDailyDemands(stale.map((r) => r.id as string))
    }

    const rows = consumption.map((row, index) => ({
      inventory_item_id: row.inventory_item_id,
      location_id: row.location_id,
      date: row.date,
      units: row.units,
      source: row.source,
      was_stockout: withStockouts[index].was_stockout,
      excluded: withStockouts[index].was_stockout,
      exclusion_reason: withStockouts[index].was_stockout
        ? "store was out of stock"
        : null,
    }))

    if (rows.length) {
      await this.pom.createItemDailyDemands(rows)
    }

    return rows.length
  }

  /**
   * Rebuild every store a warehouse serves.
   *
   * @returns Rows written per store, so a caller can report what it did rather
   * than claiming success blindly.
   */
  async rebuildWarehouseDemand(
    warehouseId: string,
    from: Date,
    to: Date,
    balanceFor: (storeId: string) => Promise<Map<string, number>>
  ): Promise<Map<string, number>> {
    const stores = (await this.resolveServedStores([warehouseId])).get(
      warehouseId
    ) ?? []

    const written = new Map<string, number>()
    for (const storeId of stores) {
      written.set(
        storeId,
        await this.rebuildStoreDemand(
          storeId,
          from,
          to,
          await balanceFor(storeId)
        )
      )
    }
    return written
  }

  /**
   * Closing balance per item per day, reconstructed by unwinding the ledger
   * from today's known balance.
   *
   * The ledger is append-only and complete, so today's balance minus the
   * movements since a date gives that date's balance. This is the only way to
   * know whether a zero-sales day was an outage or genuine quiet — and the
   * distinction drives PA-3.
   */
  private replayBalances(
    movements: Record<string, unknown>[],
    currentBalances: Map<string, number>,
    asOf: Date
  ): Map<string, number> {
    const balances = new Map<string, number>()
    const byItem = new Map<string, Record<string, unknown>[]>()

    for (const movement of movements) {
      const item = movement.inventory_item_id as string
      byItem.set(item, [...(byItem.get(item) ?? []), movement])
    }

    for (const [itemId, itemMovements] of byItem) {
      const sorted = [...itemMovements].sort(
        (a, b) =>
          new Date(b.occurred_at as Date).getTime() -
          new Date(a.occurred_at as Date).getTime()
      )

      let running = currentBalances.get(itemId) ?? 0
      let cursor = new Date(asOf)

      for (const movement of sorted) {
        const day = new Date(movement.occurred_at as Date)
        while (cursor >= day) {
          balances.set(
            `${itemId}:${cursor.toISOString().slice(0, 10)}`,
            running
          )
          cursor = new Date(cursor.getTime() - MS_PER_DAY)
        }
        running -= Number(movement.quantity)
      }
    }

    return balances
  }
}
