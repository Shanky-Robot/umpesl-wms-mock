/**
 * Unit tests — Inventory port (F4.1)
 * Spec ref: §5 (the ledger pairs a movement with a balance change), NFR-1.
 *
 * This file exists because of a bug found during implementation: the ledger and
 * the workflows were calling `adjustInventory({ inventory_item_id, ... })`,
 * while Medusa's Inventory module takes `(inventoryItemId, locationId,
 * adjustment)` positionally. Every mock agreed with the wrong shape, so the
 * unit suite was green and production would have moved no stock at all.
 *
 * These assertions therefore pin the SHAPE OF THE CALL, which is the only part
 * a test double cannot verify for us.
 */

import { createInventoryPort } from "../inventory-port"

/** @param hasLevel Whether a level already exists for the item at the location. */
function makeMedusaInventory(hasLevel = true) {
  return {
    adjustInventory: jest.fn().mockResolvedValue({ stocked_quantity: 0 }),
    listInventoryLevels: jest
      .fn()
      .mockResolvedValue(hasLevel ? [{ stocked_quantity: 0 }] : []),
    createInventoryLevels: jest.fn().mockResolvedValue([{}]),
  }
}

describe("InventoryPort — Medusa call shape", () => {
  it("calls Medusa positionally, in camelCase", async () => {
    const inventory = makeMedusaInventory()
    const port = createInventoryPort(inventory)

    await port.adjustInventory({
      inventory_item_id: "iitem_1",
      location_id: "sloc_wh",
      adjustment: -60,
    })

    expect(inventory.adjustInventory).toHaveBeenCalledWith(
      "iitem_1",
      "sloc_wh",
      -60
    )
  })

  it("passes a positive adjustment through unchanged", async () => {
    const inventory = makeMedusaInventory()
    const port = createInventoryPort(inventory)

    await port.adjustInventory({
      inventory_item_id: "iitem_1",
      location_id: "sloc_store",
      adjustment: 55,
    })

    expect(inventory.adjustInventory).toHaveBeenCalledWith(
      "iitem_1",
      "sloc_store",
      55
    )
  })

  it("rejects a zero adjustment rather than recording a no-op", async () => {
    const inventory = makeMedusaInventory()
    const port = createInventoryPort(inventory)

    await expect(
      port.adjustInventory({
        inventory_item_id: "iitem_1",
        location_id: "sloc_wh",
        adjustment: 0,
      })
    ).rejects.toThrow(/zero/i)

    expect(inventory.adjustInventory).not.toHaveBeenCalled()
  })

  it("propagates a failure from Medusa rather than swallowing it", async () => {
    const inventory = makeMedusaInventory()
    inventory.adjustInventory.mockRejectedValueOnce(
      new Error("no inventory level at this location")
    )
    const port = createInventoryPort(inventory)

    // The ledger relies on this: it writes no movement when the balance change
    // fails, which only works if the failure actually reaches it.
    await expect(
      port.adjustInventory({
        inventory_item_id: "iitem_1",
        location_id: "sloc_wh",
        adjustment: -1,
      })
    ).rejects.toThrow(/inventory level/i)
  })
})

describe("InventoryPort — an item with no level at a location", () => {
  it("creates the level when stock is ARRIVING", async () => {
    const inventory = makeMedusaInventory(false)
    const port = createInventoryPort(inventory)

    await port.adjustInventory({
      inventory_item_id: "iitem_new",
      location_id: "sloc_wh",
      adjustment: 40,
    })

    // Goods arriving is precisely what makes an item stocked somewhere. Medusa
    // refuses to adjust a level that does not exist, and a newly registered
    // item has none anywhere — so a first receipt would fail with a framework
    // error that says nothing about what the user did wrong.
    expect(inventory.createInventoryLevels).toHaveBeenCalledWith([
      {
        inventory_item_id: "iitem_new",
        location_id: "sloc_wh",
        stocked_quantity: 0,
      },
    ])
    expect(inventory.adjustInventory).toHaveBeenCalledWith(
      "iitem_new",
      "sloc_wh",
      40
    )
  })

  it("REFUSES when stock is being issued", async () => {
    const inventory = makeMedusaInventory(false)
    const port = createInventoryPort(inventory)

    await expect(
      port.adjustInventory({
        inventory_item_id: "iitem_new",
        location_id: "sloc_wh",
        adjustment: -40,
      })
    ).rejects.toThrow(/no stock is held/i)

    // Creating a level here would let the balance go negative and hide the
    // real problem: nobody ever put this item into that location.
    expect(inventory.createInventoryLevels).not.toHaveBeenCalled()
    expect(inventory.adjustInventory).not.toHaveBeenCalled()
  })

  it("does not create a level when one already exists", async () => {
    const inventory = makeMedusaInventory(true)
    const port = createInventoryPort(inventory)

    await port.adjustInventory({
      inventory_item_id: "iitem_1",
      location_id: "sloc_wh",
      adjustment: 10,
    })

    expect(inventory.createInventoryLevels).not.toHaveBeenCalled()
  })
})
