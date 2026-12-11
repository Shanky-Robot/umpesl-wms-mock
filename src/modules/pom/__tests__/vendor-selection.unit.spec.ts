/**
 * Unit tests — Vendor selection ladder (F5.1 PA-17)
 * Spec ref: §4 (selection), UI journey J4 ("Selection today" strip).
 *
 * Two properties matter beyond "picks the right vendor":
 *
 * 1. **Determinism.** Two runs on identical data must choose the same vendor,
 *    or a stored suggestion cannot be reproduced and NFR-2 fails.
 * 2. **Exclusions are reported, not filtered.** A buyer who cannot see that a
 *    vendor was considered and dropped assumes the mapping is missing and
 *    creates a duplicate — the most common way a sourcing table rots.
 */

import {
  effectiveLeadTime,
  explainSelection,
  isLeadTimeProven,
  selectVendor,
  type SourcingCandidate,
} from "../vendor-selection"

const NOW = new Date("2026-08-10T00:00:00.000Z")

function candidate(over: Partial<SourcingCandidate> = {}): SourcingCandidate {
  return {
    vendor_item_id: "vi_1",
    vendor_id: "vend_b",
    vendor_name: "Vendor B",
    vendor_status: "active",
    is_active: true,
    is_preferred: false,
    priority_rank: null,
    unit_price: "100",
    lead_time_days: null,
    vendor_lead_time_days: 7,
    lead_time_stddev_days: null,
    lead_time_observation_count: 0,
    contract_id: null,
    contract_expires_at: null,
    reliability_score: null,
    min_order_quantity: null,
    order_multiple: null,
    case_pack_size: null,
    ...over,
  }
}

describe("selectVendor — the ladder decides in order (PA-17)", () => {
  it("preferred wins before anything else is compared", () => {
    const result = selectVendor(
      [
        candidate({ vendor_id: "cheap", unit_price: "10", reliability_score: 99 }),
        candidate({ vendor_id: "pref", is_preferred: true, unit_price: "500" }),
      ],
      NOW
    )

    expect(result.chosen?.vendor_id).toBe("pref")
    expect(result.deciding_step).toBe("is_preferred")
    // The point of the strip: nothing below rung 1 was even reached.
    expect(result.steps_evaluated).toEqual(["is_preferred"])
  })

  it("falls to reliability when neither is preferred", () => {
    const result = selectVendor(
      [
        candidate({ vendor_id: "a", reliability_score: 60, unit_price: "10" }),
        candidate({ vendor_id: "b", reliability_score: 90, unit_price: "500" }),
      ],
      NOW
    )

    expect(result.chosen?.vendor_id).toBe("b")
    expect(result.deciding_step).toBe("reliability")
  })

  it("falls to price when preference and reliability are level", () => {
    const result = selectVendor(
      [
        candidate({ vendor_id: "dear", unit_price: "500" }),
        candidate({ vendor_id: "cheap", unit_price: "100" }),
      ],
      NOW
    )

    expect(result.chosen?.vendor_id).toBe("cheap")
    expect(result.deciding_step).toBe("unit_price")
  })

  it("falls to lead time when price ties", () => {
    const result = selectVendor(
      [
        candidate({ vendor_id: "slow", vendor_lead_time_days: 14 }),
        candidate({ vendor_id: "fast", vendor_lead_time_days: 3 }),
      ],
      NOW
    )

    expect(result.chosen?.vendor_id).toBe("fast")
    expect(result.deciding_step).toBe("lead_time")
  })

  it("falls to vendor id last, so the result is reproducible", () => {
    const result = selectVendor(
      [candidate({ vendor_id: "zzz" }), candidate({ vendor_id: "aaa" })],
      NOW
    )

    expect(result.chosen?.vendor_id).toBe("aaa")
    expect(result.deciding_step).toBe("vendor_id")
  })

  it("is deterministic regardless of input order", () => {
    const a = candidate({ vendor_id: "a" })
    const b = candidate({ vendor_id: "b" })

    // Identical data, opposite order in. A suggestion stored last Tuesday must
    // replay to the same vendor.
    expect(selectVendor([a, b], NOW).chosen?.vendor_id).toBe(
      selectVendor([b, a], NOW).chosen?.vendor_id
    )
  })

  it("uses the item override for lead time, not the vendor default (FR-13)", () => {
    const result = selectVendor(
      [
        candidate({ vendor_id: "override", lead_time_days: 3, vendor_lead_time_days: 20 }),
        candidate({ vendor_id: "default", lead_time_days: null, vendor_lead_time_days: 10 }),
      ],
      NOW
    )

    expect(result.chosen?.vendor_id).toBe("override")
  })
})

describe("selectVendor — exclusions are reported, never hidden", () => {
  it("excludes a vendor on hold and says why", () => {
    const result = selectVendor(
      [
        candidate({ vendor_id: "held", vendor_status: "hold", vendor_name: "Vijay Traders" }),
        candidate({ vendor_id: "ok" }),
      ],
      NOW
    )

    expect(result.chosen?.vendor_id).toBe("ok")
    expect(result.excluded).toHaveLength(1)
    expect(result.excluded[0].reason).toBe("vendor_on_hold")
    expect(result.excluded[0].detail).toContain("Vijay Traders")
  })

  it("excludes a blacklisted vendor", () => {
    const result = selectVendor(
      [candidate({ vendor_id: "bad", vendor_status: "blacklisted" })],
      NOW
    )

    expect(result.chosen).toBeNull()
    expect(result.excluded[0].reason).toBe("vendor_blacklisted")
  })

  it("excludes an expired contract and dates it", () => {
    const result = selectVendor(
      [
        candidate({
          vendor_id: "expired",
          contract_id: "CTR-2025-088",
          contract_expires_at: new Date("2026-06-30T00:00:00.000Z"),
        }),
      ],
      NOW
    )

    expect(result.chosen).toBeNull()
    expect(result.excluded[0].reason).toBe("contract_expired")
    expect(result.excluded[0].detail).toContain("2026-06-30")
  })

  it("keeps a contract that has not expired yet", () => {
    const result = selectVendor(
      [
        candidate({
          contract_expires_at: new Date("2027-03-31T00:00:00.000Z"),
        }),
      ],
      NOW
    )

    expect(result.chosen).not.toBeNull()
  })

  it("excludes a mapping with no price", () => {
    // Not about who may SEE the price — an engine cannot assess a minimum order
    // value or a budget ceiling without one, and guessing is worse than
    // declining.
    const result = selectVendor([candidate({ unit_price: null })], NOW)

    expect(result.chosen).toBeNull()
    expect(result.excluded[0].reason).toBe("no_price")
  })

  it("excludes an inactive mapping", () => {
    const result = selectVendor([candidate({ is_active: false })], NOW)

    expect(result.excluded[0].reason).toBe("mapping_inactive")
  })

  it("reports every exclusion even when one vendor survives", () => {
    const result = selectVendor(
      [
        candidate({ vendor_id: "ok" }),
        candidate({ vendor_id: "held", vendor_status: "hold" }),
        candidate({ vendor_id: "expired", contract_expires_at: "2020-01-01" }),
      ],
      NOW
    )

    expect(result.chosen?.vendor_id).toBe("ok")
    expect(result.excluded).toHaveLength(2)
  })

  it("returns nothing chosen when there are no candidates at all", () => {
    const result = selectVendor([], NOW)

    expect(result.chosen).toBeNull()
    expect(result.deciding_step).toBeNull()
  })
})

describe("explainSelection — the strip's one line", () => {
  it("names the deciding rung", () => {
    const result = selectVendor(
      [candidate({ vendor_id: "p", is_preferred: true }), candidate({ vendor_id: "q" })],
      NOW
    )

    expect(explainSelection(result)).toContain("Preferred flag set")
  })

  it("says so when there was no contest", () => {
    const result = selectVendor([candidate({ vendor_name: "Solo Supplies" })], NOW)

    // "Preferred" would be misleading with one candidate — it was not chosen
    // over anything.
    expect(explainSelection(result)).toContain("only eligible vendor")
  })

  it("distinguishes no mapping from all-excluded", () => {
    expect(explainSelection(selectVendor([], NOW))).toContain("No vendor mapped")
    expect(
      explainSelection(
        selectVendor([candidate({ vendor_status: "hold" })], NOW)
      )
    ).toContain("every mapping is excluded")
  })
})

describe("lead-time helpers", () => {
  it("prefers the item override", () => {
    expect(
      effectiveLeadTime(candidate({ lead_time_days: 3, vendor_lead_time_days: 20 }))
    ).toBe(3)
  })

  it("falls back to the vendor default", () => {
    expect(
      effectiveLeadTime(candidate({ lead_time_days: null, vendor_lead_time_days: 9 }))
    ).toBe(9)
  })

  it("treats a thin observation count as unproven (PA-10)", () => {
    expect(
      isLeadTimeProven(
        candidate({ lead_time_stddev_days: 1.2, lead_time_observation_count: 4 })
      )
    ).toBe(false)
    expect(
      isLeadTimeProven(
        candidate({ lead_time_stddev_days: 1.2, lead_time_observation_count: 18 })
      )
    ).toBe(true)
  })

  it("treats a missing spread as unproven however many orders landed", () => {
    // Never assume a new vendor is punctual.
    expect(
      isLeadTimeProven(
        candidate({ lead_time_stddev_days: null, lead_time_observation_count: 50 })
      )
    ).toBe(false)
  })
})
