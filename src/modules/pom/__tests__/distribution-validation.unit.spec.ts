/**
 * Unit tests — Distribution validation rules (F4.1)
 * Spec ref: §8 (validation table), §8.1 (UOM consistency), §9 (error mapping).
 * PRD ref:  FR-7, FR-10, FR-12…FR-18, EC-1, EC-2, EC-3, EC-7, EC-8, EC-12.
 *
 * TDD: the validators below do not exist yet and must fail until implemented.
 *
 * Several of these assert that something is DELIBERATELY ALLOWED. Those are the
 * ones worth reading twice — the obvious implementation forbids them, and the
 * spec argues at length that forbidding them makes staff stop recording data.
 */

import {
  assertApprovedQuantity,
  assertIndentTransition,
  assertReceiptQuantities,
  assertSinglePreferredVendor,
  assertLineUom,
  assertLocationDeactivatable,
  IndentStatus,
} from "../distribution-validation"

describe("Indent lifecycle (FR-12)", () => {
  it("allows the forward path", () => {
    expect(() =>
      assertIndentTransition(IndentStatus.DRAFT, IndentStatus.SUBMITTED)
    ).not.toThrow()
    expect(() =>
      assertIndentTransition(IndentStatus.SUBMITTED, IndentStatus.APPROVED)
    ).not.toThrow()
    expect(() =>
      assertIndentTransition(IndentStatus.APPROVED, IndentStatus.PARTIALLY_FULFILLED)
    ).not.toThrow()
    expect(() =>
      assertIndentTransition(
        IndentStatus.PARTIALLY_FULFILLED,
        IndentStatus.FULFILLED
      )
    ).not.toThrow()
  })

  it("rejects skipping approval", () => {
    expect(() =>
      assertIndentTransition(IndentStatus.SUBMITTED, IndentStatus.FULFILLED)
    ).toThrow(/status/i)
  })

  it("rejects reopening a fulfilled indent", () => {
    expect(() =>
      assertIndentTransition(IndentStatus.FULFILLED, IndentStatus.APPROVED)
    ).toThrow(/status/i)
  })

  it("allows cancellation before fulfilment but not after", () => {
    expect(() =>
      assertIndentTransition(IndentStatus.APPROVED, IndentStatus.CANCELLED)
    ).not.toThrow()
    expect(() =>
      assertIndentTransition(IndentStatus.FULFILLED, IndentStatus.CANCELLED)
    ).toThrow(/status/i)
  })
})

describe("Indent approval quantities (FR-13, EC-1)", () => {
  // Approval and receipt are different acts and use different validators.
  // Approving a different quantity is a DECISION (allocation, promotions) and
  // needs no justification; a receipt differing from what was dispatched is a
  // DISCREPANCY and does — see assertReceiptQuantities below.

  it("allows approving less than requested, with no reason required", () => {
    expect(() =>
      assertApprovedQuantity({ requested: 100, approved: 40 })
    ).not.toThrow()
  })

  it("allows approving MORE than requested (EC-1)", () => {
    // The warehouse may know about an upcoming promotion the store does not.
    // Capping at the requested figure would force an out-of-system workaround.
    expect(() =>
      assertApprovedQuantity({ requested: 100, approved: 120 })
    ).not.toThrow()
  })

  it("rejects a negative approved quantity", () => {
    expect(() =>
      assertApprovedQuantity({ requested: 100, approved: -1 })
    ).toThrow(/negative/i)
  })
})

describe("Goods receipt variance (FR-16, EC-2, EC-3)", () => {
  it("accepts an exact match without a reason", () => {
    expect(() =>
      assertReceiptQuantities({ expected: 50, actual: 50 })
    ).not.toThrow()
  })

  it("requires a reason when less is received than dispatched (EC-2)", () => {
    expect(() =>
      assertReceiptQuantities({ expected: 50, actual: 45 })
    ).toThrow(/reason/i)

    expect(() =>
      assertReceiptQuantities({ expected: 50, actual: 45, reason: "damaged in transit" })
    ).not.toThrow()
  })

  it("requires a reason when MORE is received than dispatched (EC-3)", () => {
    // Over-receipt is a real counting outcome. Discarding it silently would
    // leave the ledger disagreeing with the shelf.
    expect(() =>
      assertReceiptQuantities({ expected: 50, actual: 55 })
    ).toThrow(/reason/i)

    expect(() =>
      assertReceiptQuantities({ expected: 50, actual: 55, reason: "miscount on dispatch" })
    ).not.toThrow()
  })

  it("does not block completion once a reason is supplied", () => {
    expect(() =>
      assertReceiptQuantities({ expected: 50, actual: 0, reason: "shipment lost" })
    ).not.toThrow()
  })
})

describe("Preferred vendor invariant (FR-7, EC-7)", () => {
  it("accepts the first preferred mapping for an item", () => {
    expect(() =>
      assertSinglePreferredVendor({
        inventory_item_id: "invitem_1",
        existing: [],
        incoming: { vendor_id: "vend_1", is_preferred: true },
      })
    ).not.toThrow()
  })

  it("rejects a second preferred vendor for the same item", () => {
    expect(() =>
      assertSinglePreferredVendor({
        inventory_item_id: "invitem_1",
        existing: [{ vendor_id: "vend_1", is_preferred: true }],
        incoming: { vendor_id: "vend_2", is_preferred: true },
      })
    ).toThrow(/preferred/i)
  })

  it("allows many non-preferred vendors for one item (FR-4)", () => {
    expect(() =>
      assertSinglePreferredVendor({
        inventory_item_id: "invitem_1",
        existing: [
          { vendor_id: "vend_1", is_preferred: true },
          { vendor_id: "vend_2", is_preferred: false },
        ],
        incoming: { vendor_id: "vend_3", is_preferred: false },
      })
    ).not.toThrow()
  })

  it("allows re-saving the existing preferred vendor unchanged", () => {
    expect(() =>
      assertSinglePreferredVendor({
        inventory_item_id: "invitem_1",
        existing: [{ vendor_id: "vend_1", is_preferred: true }],
        incoming: { vendor_id: "vend_1", is_preferred: true },
      })
    ).not.toThrow()
  })
})

describe("Unit of measure consistency (§8.1)", () => {
  it("accepts a line whose UOM matches the item", () => {
    expect(() => assertLineUom({ itemUom: "EA", lineUom: "EA" })).not.toThrow()
  })

  it("rejects a line declaring a different UOM", () => {
    // EA / MTR / KG are dimensionally incompatible — there is no conversion to
    // fall back on, so a mismatch is a data error rather than a unit change.
    expect(() => assertLineUom({ itemUom: "EA", lineUom: "KG" })).toThrow(/uom/i)
    expect(() => assertLineUom({ itemUom: "MTR", lineUom: "EA" })).toThrow(/uom/i)
  })

  it("compares case-insensitively", () => {
    expect(() => assertLineUom({ itemUom: "EA", lineUom: "ea" })).not.toThrow()
  })

  it("defaults a missing line UOM to the item's rather than rejecting", () => {
    expect(() =>
      assertLineUom({ itemUom: "EA", lineUom: undefined })
    ).not.toThrow()
  })
})

describe("Negative stock is allowed and flagged (EC-8)", () => {
  it("permits a movement that takes the balance below zero", () => {
    const result = assertReceiptQuantities({
      expected: 10,
      actual: 10,
      resultingBalance: -5,
    })

    // Blocking this pushes staff to skip recording the movement entirely, which
    // destroys the very history this module exists to accumulate.
    expect(result.flagged).toBe(true)
    expect(result.flag_reason).toMatch(/negative/i)
  })

  it("does not flag a non-negative outcome", () => {
    const result = assertReceiptQuantities({
      expected: 10,
      actual: 10,
      resultingBalance: 5,
    })

    expect(result.flagged).toBe(false)
  })
})

describe("Location deactivation (FR-2, EC-12)", () => {
  it("allows deactivating an empty location with no open indents", () => {
    expect(() =>
      assertLocationDeactivatable({ onHandQuantity: 0, openIndentCount: 0 })
    ).not.toThrow()
  })

  it("blocks deactivation while stock remains", () => {
    expect(() =>
      assertLocationDeactivatable({ onHandQuantity: 12, openIndentCount: 0 })
    ).toThrow(/stock/i)
  })

  it("blocks deactivation while indents are open", () => {
    expect(() =>
      assertLocationDeactivatable({ onHandQuantity: 0, openIndentCount: 2 })
    ).toThrow(/indent/i)
  })
})
