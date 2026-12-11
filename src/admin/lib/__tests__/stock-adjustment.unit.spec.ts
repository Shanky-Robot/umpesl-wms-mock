/**
 * Unit tests — manual stock adjustment arithmetic (FR-10, FR-21).
 *
 * The sign is the whole risk. `stock_movement` is append-only, so a posting made
 * in the wrong direction cannot be corrected — only offset, leaving two rows
 * that both need explaining. These tests pin the direction for each mode and,
 * in particular, that a write-off is never signed twice.
 */

import {
  buildPosting,
  computeDelta,
  validatePosting,
} from "../stock-adjustment"

describe("computeDelta — counted mode", () => {
  it("posts the difference when the count is higher than the system", () => {
    expect(computeDelta({ mode: "count", quantity: 120, onHand: 100 })).toBe(20)
  })

  it("posts a negative difference when the count is lower", () => {
    expect(computeDelta({ mode: "count", quantity: 80, onHand: 100 })).toBe(-20)
  })

  it("posts nothing when the count agrees with the system", () => {
    expect(computeDelta({ mode: "count", quantity: 100, onHand: 100 })).toBe(0)
  })

  it("treats a location with no level as holding nothing", () => {
    // Not the same as a balance of zero for validation, but the arithmetic is
    // identical: everything counted is new.
    expect(computeDelta({ mode: "count", quantity: 40, onHand: undefined })).toBe(
      40
    )
  })
})

describe("computeDelta — delta mode", () => {
  it("passes a positive change straight through", () => {
    expect(computeDelta({ mode: "delta", quantity: 25, onHand: 100 })).toBe(25)
  })

  it("passes a negative change straight through", () => {
    expect(computeDelta({ mode: "delta", quantity: -25, onHand: 100 })).toBe(-25)
  })
})

describe("computeDelta — wastage mode", () => {
  it("is a loss when entered positively", () => {
    expect(computeDelta({ mode: "wastage", quantity: 12, onHand: 100 })).toBe(-12)
  })

  it("is STILL a loss when someone types a minus", () => {
    // Otherwise "write off -12" would read as a gain of twelve, which is the
    // exact opposite of what the person meant and produces stock from nothing.
    expect(computeDelta({ mode: "wastage", quantity: -12, onHand: 100 })).toBe(
      -12
    )
  })
})

describe("buildPosting — what actually goes on the wire", () => {
  it("sends the signed delta for an adjustment", () => {
    expect(buildPosting({ mode: "delta", quantity: -30, onHand: 100 })).toEqual({
      delta: -30,
      payloadQuantity: -30,
      movement_type: "adjustment",
    })
  })

  it("sends a MAGNITUDE for wastage, never a signed value", () => {
    // The route derives direction from the movement type. Sending -12 here
    // would be negated a second time and ADD twelve units of spoiled stock.
    expect(buildPosting({ mode: "wastage", quantity: 12, onHand: 100 })).toEqual({
      delta: -12,
      payloadQuantity: 12,
      movement_type: "wastage",
    })
  })

  it("converts a counted total into an adjustment, not a set", () => {
    expect(buildPosting({ mode: "count", quantity: 90, onHand: 100 })).toEqual({
      delta: -10,
      payloadQuantity: -10,
      movement_type: "adjustment",
    })
  })
})

describe("validatePosting", () => {
  const reason = "Quarterly count"

  it("requires a reason", () => {
    expect(
      validatePosting({ mode: "delta", quantity: 5, onHand: 10 }, "   ")
    ).toMatch(/reason is required/i)
  })

  it("refuses a no-op count rather than writing an empty row", () => {
    expect(
      validatePosting({ mode: "count", quantity: 100, onHand: 100 }, reason)
    ).toMatch(/already matches/i)
  })

  it("refuses removing from a location that holds nothing", () => {
    expect(
      validatePosting({ mode: "delta", quantity: -5, onHand: undefined }, reason)
    ).toMatch(/not stocked at this location/i)
  })

  it("allows ADDING to a location that holds nothing", () => {
    // Stock arriving is what makes an item stocked somewhere; refusing this
    // would leave a new item permanently unusable.
    expect(
      validatePosting({ mode: "delta", quantity: 5, onHand: undefined }, reason)
    ).toBeNull()
  })

  it("refuses a posting that would drive the balance negative", () => {
    expect(
      validatePosting({ mode: "wastage", quantity: 150, onHand: 100 }, reason)
    ).toMatch(/cannot go negative/i)
  })

  it("allows a posting that takes the balance exactly to zero", () => {
    expect(
      validatePosting({ mode: "wastage", quantity: 100, onHand: 100 }, reason)
    ).toBeNull()
  })
})
