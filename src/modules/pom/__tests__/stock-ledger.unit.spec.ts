/**
 * Unit tests — Stock movement ledger (F4.1)
 * Spec ref: §3.6 (StockMovement), §5 (StockLedgerService is the sole writer),
 *           §6.4 (compensation posts reversals), §8 (validation), §14.
 * PRD ref:  FR-19…FR-23, SC-4, SC-6, EC-9, EC-13.
 *
 * TDD: `StockLedgerService` does not exist yet; every case must fail until it does.
 *
 * The ledger is the training data for the planned forecasting feature, so the
 * properties asserted here are not bookkeeping niceties — a wrong sign or a
 * silently deleted row corrupts a model nobody can later audit.
 */

import { StockLedgerService } from "../stock-ledger"
import { MovementType } from "../types"

// ─── Test doubles ─────────────────────────────────────────────────────────────

function makeInventoryModule() {
  return {
    adjustInventory: jest.fn().mockResolvedValue(undefined),
  }
}

function makeRepo() {
  const rows: Record<string, unknown>[] = []
  return {
    rows,
    create: jest.fn(async (data: Record<string, unknown>) => {
      const row = { id: `mov_${rows.length + 1}`, ...data }
      rows.push(row)
      return row
    }),
    retrieve: jest.fn(async (id: string) => rows.find((r) => r.id === id)),
    update: jest.fn(async () => {
      throw new Error("stock_movement is append-only")
    }),
    delete: jest.fn(async () => {
      throw new Error("stock_movement is append-only")
    }),
  }
}

function makeService() {
  const repo = makeRepo()
  const inventory = makeInventoryModule()
  const service = new StockLedgerService({ repo, inventory })
  return { service, repo, inventory }
}

const BASE = {
  inventory_item_id: "invitem_1",
  location_id: "sloc_store_a",
  occurred_at: new Date("2026-08-01T10:00:00.000Z"),
  created_by: "user_1",
}

describe("StockLedgerService — movement direction (FR-19, FR-20)", () => {
  it.each([
    [MovementType.PO_RECEIPT, 50, 50],
    [MovementType.GRN_RECEIPT, 30, 30],
    [MovementType.TRANSFER_IN, 10, 10],
  ])("records %s as a positive quantity", async (type, qty, expected) => {
    const { service, repo } = makeService()

    await service.record({ ...BASE, movement_type: type, quantity: qty })

    expect(repo.rows[0]).toMatchObject({ quantity: expected })
  })

  // `wastage` carries a reason here because it is one of the two types that
  // require one (see the reason cases below); this block is asserting sign
  // only, so it supplies the reason rather than restating that rule.
  it.each([
    [MovementType.INDENT_ISSUE, 30, -30, undefined],
    [MovementType.TRANSFER_OUT, 10, -10, undefined],
    [MovementType.WASTAGE, 5, -5, "expired"],
  ])(
    "records %s as a negative quantity",
    async (type, qty, expected, reason) => {
      const { service, repo } = makeService()

      await service.record({
        ...BASE,
        movement_type: type,
        quantity: qty,
        reason,
      })

      expect(repo.rows[0]).toMatchObject({ quantity: expected })
    }
  )

  it("allows an adjustment in either direction", async () => {
    const { service, repo } = makeService()

    await service.record({
      ...BASE,
      movement_type: MovementType.ADJUSTMENT,
      quantity: -3,
      reason: "cycle count shortfall",
    })
    await service.record({
      ...BASE,
      movement_type: MovementType.ADJUSTMENT,
      quantity: 3,
      reason: "cycle count surplus",
    })

    expect(repo.rows.map((r) => r.quantity)).toEqual([-3, 3])
  })

  it("writes exactly one row per recorded event (FR-19)", async () => {
    const { service, repo } = makeService()

    await service.record({
      ...BASE,
      movement_type: MovementType.GRN_RECEIPT,
      quantity: 12,
    })

    expect(repo.create).toHaveBeenCalledTimes(1)
    expect(repo.rows).toHaveLength(1)
  })
})

describe("StockLedgerService — wastage is distinct from issue (FR-21, EC-13)", () => {
  it("keeps sell-through and spoilage as separate movement types", async () => {
    const { service, repo } = makeService()

    // 50 dispatched to a store, 20 sold, 30 binned.
    await service.record({
      ...BASE,
      movement_type: MovementType.GRN_RECEIPT,
      quantity: 50,
    })
    await service.record({
      ...BASE,
      movement_type: MovementType.ADJUSTMENT,
      quantity: -20,
      reason: "sold",
    })
    await service.record({
      ...BASE,
      movement_type: MovementType.WASTAGE,
      quantity: 30,
      reason: "expired",
    })

    const byType = repo.rows.map((r) => r.movement_type)
    expect(byType).toContain(MovementType.WASTAGE)
    expect(byType).toContain(MovementType.ADJUSTMENT)

    // The point of the separation: demand learning must see 20, not 50.
    const wastage = repo.rows.filter(
      (r) => r.movement_type === MovementType.WASTAGE
    )
    expect(wastage).toHaveLength(1)
    expect(wastage[0]).toMatchObject({ quantity: -30 })
  })

  it("requires a reason for wastage", async () => {
    const { service } = makeService()

    await expect(
      service.record({
        ...BASE,
        movement_type: MovementType.WASTAGE,
        quantity: 5,
      })
    ).rejects.toThrow(/reason/i)
  })

  it("requires a reason for a manual adjustment (FR-10)", async () => {
    const { service } = makeService()

    await expect(
      service.record({
        ...BASE,
        movement_type: MovementType.ADJUSTMENT,
        quantity: -5,
      })
    ).rejects.toThrow(/reason/i)
  })
})

describe("StockLedgerService — business time (FR-20, EC-9)", () => {
  it("stores the supplied business date, not the time of entry", async () => {
    const { service, repo } = makeService()
    const backdated = new Date("2026-07-15T08:00:00.000Z")

    await service.record({
      ...BASE,
      occurred_at: backdated,
      movement_type: MovementType.GRN_RECEIPT,
      quantity: 8,
    })

    expect(repo.rows[0]).toMatchObject({ occurred_at: backdated })
  })

  it("accepts a movement dated before ones already recorded (EC-9)", async () => {
    const { service, repo } = makeService()

    await service.record({
      ...BASE,
      occurred_at: new Date("2026-08-01T00:00:00.000Z"),
      movement_type: MovementType.GRN_RECEIPT,
      quantity: 10,
    })
    await service.record({
      ...BASE,
      occurred_at: new Date("2026-07-20T00:00:00.000Z"),
      movement_type: MovementType.GRN_RECEIPT,
      quantity: 5,
    })

    // Late data entry is normal in this domain; rejecting it would lose the
    // event entirely, and ordering is by business date regardless.
    expect(repo.rows).toHaveLength(2)
  })
})

describe("StockLedgerService — append-only (FR-22, SC-4)", () => {
  it("exposes no update or delete operation", () => {
    const { service } = makeService()

    expect(
      (service as unknown as Record<string, unknown>).updateMovement
    ).toBeUndefined()
    expect(
      (service as unknown as Record<string, unknown>).deleteMovement
    ).toBeUndefined()
  })

  it("corrects by posting a compensating movement, leaving the original intact (§6.4)", async () => {
    const { service, repo } = makeService()

    const original = await service.record({
      ...BASE,
      movement_type: MovementType.INDENT_ISSUE,
      quantity: 30,
      reference_type: "grn",
      reference_id: "grn_1",
    })

    await service.reverse(original.id as string, "dispatch rolled back")

    expect(repo.rows).toHaveLength(2)
    expect(repo.update).not.toHaveBeenCalled()
    expect(repo.delete).not.toHaveBeenCalled()

    // Two rows summing to zero — the ledger records what was attempted.
    const total = repo.rows.reduce((n, r) => n + (r.quantity as number), 0)
    expect(total).toBe(0)
  })

  it("links a reversal to the movement it compensates", async () => {
    const { service, repo } = makeService()

    const original = await service.record({
      ...BASE,
      movement_type: MovementType.INDENT_ISSUE,
      quantity: 30,
    })
    await service.reverse(original.id as string, "rolled back")

    expect(repo.rows[1]).toMatchObject({ reverses_movement_id: original.id })
  })
})

describe("StockLedgerService — balance coupling (NFR-1)", () => {
  it("adjusts the inventory balance for every movement it writes", async () => {
    const { service, inventory } = makeService()

    await service.record({
      ...BASE,
      movement_type: MovementType.GRN_RECEIPT,
      quantity: 25,
    })

    expect(inventory.adjustInventory).toHaveBeenCalledTimes(1)
    expect(inventory.adjustInventory).toHaveBeenCalledWith(
      expect.objectContaining({
        inventory_item_id: BASE.inventory_item_id,
        location_id: BASE.location_id,
        adjustment: 25,
      })
    )
  })

  it("writes no movement when the balance adjustment fails", async () => {
    const { service, repo, inventory } = makeService()
    inventory.adjustInventory.mockRejectedValueOnce(new Error("inventory down"))

    await expect(
      service.record({
        ...BASE,
        movement_type: MovementType.GRN_RECEIPT,
        quantity: 25,
      })
    ).rejects.toThrow()

    // Ledger and balances must never disagree, so a partial effect is not
    // acceptable in either direction.
    expect(repo.rows).toHaveLength(0)
  })

  it("records the acting user (SC-6)", async () => {
    const { service, repo } = makeService()

    await service.record({
      ...BASE,
      movement_type: MovementType.GRN_RECEIPT,
      quantity: 1,
    })

    expect(repo.rows[0]).toMatchObject({ created_by: "user_1" })
  })
})
