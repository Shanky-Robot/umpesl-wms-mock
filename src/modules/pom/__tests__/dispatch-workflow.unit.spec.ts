/**
 * Unit tests — Dispatch / receive workflow compensation (F4.1)
 * Spec ref: §6.1 (dispatch), §6.2 (receive), §6.4 (compensation posts
 *           reversals), §14 ("force failure at each step and assert no partial
 *           effect"), NFR-1.
 *
 * TDD: these workflows do not exist yet; every case must fail until they do.
 *
 * ADDED by the pre-implementation review (finding M-1). This was the highest-risk
 * untested area in the design: a dispatch spans two systems — POM documents and
 * the Medusa Inventory module — and a half-applied dispatch leaves stock that
 * physically moved but is not recorded, or recorded but not moved. NFR-1's whole
 * promise lives in these tests.
 *
 * Each test fails ONE step and asserts the world is unchanged afterwards.
 */

import { createMedusaContainer } from "@medusajs/framework/utils";

import {
  dispatchIndentWorkflow,
  receiveGrnWorkflow,
  STOCK_INVENTORY,
  STOCK_LEDGER,
} from "../../../workflows/pom/distribution";
import { asValue } from "../../../lib/di"
import { POM_MODULE } from "../../pom";

// ─── Test doubles ─────────────────────────────────────────────────────────────

interface WorldState {
  warehouseQty: number;
  storeQty: number;
  movements: { quantity: number; movement_type: string; location_id: string }[];
  grns: { id: string; status: string }[];
  indentStatus: string;
}

function makeWorld(): WorldState {
  return {
    warehouseQty: 500,
    storeQty: 0,
    movements: [],
    grns: [],
    indentStatus: "approved",
  };
}

/**
 * A container whose services mutate `world`, with a `failAt` switch so a test
 * can break exactly one step. Compensation must restore `world` to its initial
 * value — compared by snapshot, so a partial effect anywhere shows up.
 */
function makeContainer(world: WorldState, failAt?: string) {
  const guard = (step: string) => {
    if (failAt === step) {
      throw new Error(`forced failure at ${step}`);
    }
  };

  // A real Medusa container, not a `{ resolve }` stand-in: the workflow engine
  // builds a child container from whatever it is handed, so a plain object's
  // `resolve` is never consulted and every step would fail to resolve anything.
  const container = createMedusaContainer();

  // The PORT, not Medusa's Inventory module: the port speaks snake_case and is
  // the only thing that knows Medusa wants positional camelCase arguments.
  //
  // Only the LEDGER calls it. That mirrors production: pairing a movement with
  // its balance change in one place is what stops a dispatch being applied
  // twice, which is exactly what happened when the workflow adjusted stock as
  // a separate step.
  const adjust = ({
    location_id,
    adjustment,
  }: {
    location_id: string;
    adjustment: number;
  }) => {
    guard("adjust-inventory");
    if (location_id === "sloc_wh") world.warehouseQty += adjustment;
    else world.storeQty += adjustment;
  };

  container.register(
    STOCK_INVENTORY,
    asValue({ adjustInventory: jest.fn(async (input) => adjust(input)) }),
  );

  container.register(
    STOCK_LEDGER,
    asValue({
      record: jest.fn(
        async (m: {
          quantity: number;
          movement_type: string;
          location_id: string;
        }) => {
          guard("write-movements");
          adjust({ location_id: m.location_id, adjustment: m.quantity });
          world.movements.push({
            quantity: m.quantity,
            movement_type: m.movement_type,
            location_id: m.location_id,
          });
          return { id: `mov_${world.movements.length}` };
        },
      ),
      reverse: jest.fn(async (id: string) => {
        const original = world.movements[Number(id.split("_")[1]) - 1];
        adjust({
          location_id: original.location_id,
          adjustment: -original.quantity,
        });
        world.movements.push({
          quantity: -original.quantity,
          movement_type: original.movement_type,
          location_id: original.location_id,
        });
      }),
    }),
  );

  container.register(
    POM_MODULE,
    asValue({
      // The workflows read document state rather than trusting their input —
      // a caller cannot talk the warehouse into dispatching an unapproved
      // indent by asserting a status in the request body.
      retrieveIndent: jest.fn(async (id: string) => ({
        id,
        status: world.indentStatus,
      })),
      listIndentLines: jest.fn(async () => []),
      retrieveGrn: jest.fn(async (id: string) =>
        world.grns.find((g) => g.id === id),
      ),
      createGrn: jest.fn(async () => {
        guard("create-grn");
        const grn = { id: "grn_1", status: "dispatched" };
        world.grns.push(grn);
        return grn;
      }),
      deleteGrn: jest.fn(async (id: string) => {
        world.grns = world.grns.filter((g) => g.id !== id);
      }),
      recordGrnReceipt: jest.fn(async (id: string) => {
        guard("record-received-quantities");
        const grn = world.grns.find((g) => g.id === id);
        if (grn) grn.status = "received";
      }),
      revertGrnReceipt: jest.fn(async (id: string) => {
        const grn = world.grns.find((g) => g.id === id);
        if (grn) grn.status = "dispatched";
      }),
      updateIndentStatus: jest.fn(async (_id: string, status: string) => {
        guard("update-indent-status");
        world.indentStatus = status;
      }),
      // Compensation restores through a separate door: rolling a status
      // backwards is not a legal forward transition.
      restoreIndentStatus: jest.fn(async (_id: string, status: string) => {
        world.indentStatus = status;
      }),
    }),
  );

  return container;
}

const DISPATCH_INPUT = {
  indent_id: "ind_1",
  from_location_id: "sloc_wh",
  to_location_id: "sloc_store_a",
  lines: [{ inventory_item_id: "invitem_1", quantity_dispatched: 60 }],
  dispatched_by: "user_1",
};

describe("dispatch workflow — happy path (§6.1)", () => {
  it("moves stock, writes the ledger and advances the indent", async () => {
    const world = makeWorld();

    await dispatchIndentWorkflow(makeContainer(world)).run({
      input: DISPATCH_INPUT,
    });

    expect(world.warehouseQty).toBe(440);
    expect(world.grns).toHaveLength(1);
    expect(world.movements).toHaveLength(1);
    expect(world.movements[0]).toMatchObject({
      quantity: -60,
      movement_type: "indent_issue",
    });
    expect(world.indentStatus).toBe("fulfilled");
  });
});

describe("dispatch workflow — compensation (§6.4, NFR-1)", () => {
  it("leaves nothing behind when GRN creation fails", async () => {
    const world = makeWorld();
    const before = JSON.parse(JSON.stringify(world));

    await expect(
      dispatchIndentWorkflow(makeContainer(world, "create-grn")).run({
        input: DISPATCH_INPUT,
      }),
    ).rejects.toMatchObject({ message: expect.any(String) });

    expect(world).toEqual(before);
  });

  it("removes the GRN when the inventory adjustment fails", async () => {
    const world = makeWorld();

    await expect(
      dispatchIndentWorkflow(makeContainer(world, "adjust-inventory")).run({
        input: DISPATCH_INPUT,
      }),
    ).rejects.toMatchObject({ message: expect.any(String) });

    expect(world.grns).toHaveLength(0);
    expect(world.warehouseQty).toBe(500);
    expect(world.movements).toHaveLength(0);
  });

  it("restores the warehouse balance when the ledger write fails", async () => {
    const world = makeWorld();

    await expect(
      dispatchIndentWorkflow(makeContainer(world, "write-movements")).run({
        input: DISPATCH_INPUT,
      }),
    ).rejects.toMatchObject({ message: expect.any(String) });

    // The balance was already decremented by the prior step; compensation must
    // put it back or the warehouse silently loses 60 units.
    expect(world.warehouseQty).toBe(500);
    expect(world.grns).toHaveLength(0);
  });

  it("reverses the movement rather than deleting it when a later step fails (§6.4)", async () => {
    const world = makeWorld();

    await expect(
      dispatchIndentWorkflow(makeContainer(world, "update-indent-status")).run({
        input: DISPATCH_INPUT,
      }),
    ).rejects.toMatchObject({ message: expect.any(String) });

    // The ledger is append-only, so a rolled-back dispatch leaves two rows
    // summing to zero. Deleting would make the ledger untrustworthy as history.
    expect(world.movements).toHaveLength(2);
    expect(world.movements.reduce((n, m) => n + m.quantity, 0)).toBe(0);
    expect(world.warehouseQty).toBe(500);
  });

  it("leaves the indent in its original status after any failure", async () => {
    for (const step of [
      "create-grn",
      "adjust-inventory",
      "write-movements",
      "update-indent-status",
    ]) {
      const world = makeWorld();

      await expect(
        dispatchIndentWorkflow(makeContainer(world, step)).run({
          input: DISPATCH_INPUT,
        }),
      ).rejects.toMatchObject({ message: expect.any(String) });

      expect(world.indentStatus).toBe("approved");
    }
  });

  it("never leaves stock recorded but not moved, or moved but not recorded", async () => {
    for (const step of [
      "adjust-inventory",
      "write-movements",
      "update-indent-status",
    ]) {
      const world = makeWorld();

      await expect(
        dispatchIndentWorkflow(makeContainer(world, step)).run({
          input: DISPATCH_INPUT,
        }),
      ).rejects.toMatchObject({ message: expect.any(String) });

      // The invariant NFR-1 actually promises: ledger total and balance delta
      // agree, whatever went wrong.
      const ledgerDelta = world.movements.reduce((n, m) => n + m.quantity, 0);
      const balanceDelta = world.warehouseQty - 500;
      expect(balanceDelta).toBe(ledgerDelta);
    }
  });
});

describe("receive workflow — compensation (§6.2)", () => {
  const RECEIVE_INPUT = {
    grn_id: "grn_1",
    to_location_id: "sloc_store_a",
    lines: [
      {
        inventory_item_id: "invitem_1",
        quantity_received: 55,
        variance_reason: "5 damaged",
      },
    ],
    received_by: "user_2",
  };

  it("credits the store and writes a receipt movement", async () => {
    const world = makeWorld();
    world.grns.push({ id: "grn_1", status: "dispatched" });

    await receiveGrnWorkflow(makeContainer(world)).run({
      input: RECEIVE_INPUT,
    });

    expect(world.storeQty).toBe(55);
    expect(world.movements[0]).toMatchObject({
      quantity: 55,
      movement_type: "grn_receipt",
    });
  });

  it("restores the store balance when the ledger write fails", async () => {
    const world = makeWorld();
    world.grns.push({ id: "grn_1", status: "dispatched" });

    await expect(
      receiveGrnWorkflow(makeContainer(world, "write-movements")).run({
        input: RECEIVE_INPUT,
      }),
    ).rejects.toMatchObject({ message: expect.any(String) });

    expect(world.storeQty).toBe(0);
  });

  it("refuses to receive a GRN that was never dispatched (§8)", async () => {
    const world = makeWorld();
    world.grns.push({ id: "grn_1", status: "draft" });

    await expect(
      receiveGrnWorkflow(makeContainer(world)).run({ input: RECEIVE_INPUT }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/status/i),
    });

    expect(world.storeQty).toBe(0);
    expect(world.movements).toHaveLength(0);
  });
});
