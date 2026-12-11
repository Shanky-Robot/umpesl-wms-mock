/**
 * Unit tests — exact money arithmetic.
 *
 * The reference case is the one raised in review: a unit price carried to six
 * decimal places, multiplied by a realistic order quantity. Float arithmetic
 * gets that visibly wrong, and a basket assembled from a few dozen such lines
 * drifts far enough to disagree with the vendor's invoice.
 */

import {
  ZERO,
  compareMoney,
  formatMoney,
  isGreater,
  multiplyMoney,
  sumMoney,
  toMoney,
} from "../money"

describe("multiplyMoney — the six-decimal case", () => {
  it("handles the six-decimal reference case exactly", () => {
    expect(multiplyMoney("9.999998", 1000)).toBe("9999.998")
  })

  it("is exact where float multiplication visibly is not", () => {
    // 9.999998 x 1000 happens to print cleanly in JavaScript, so it does not
    // demonstrate the problem on its own — these two do. `0.07 * 100` is
    // 7.000000000000001 in floats, which is the shape of error that compounds
    // across a basket and ends up disagreeing with the vendor's invoice.
    expect(0.07 * 100).not.toBe(7)
    expect(multiplyMoney("0.07", 100)).toBe("7")

    expect(1.1 * 3).not.toBe(3.3)
    expect(multiplyMoney("1.1", 3)).toBe("3.3")
  })

  it("keeps precision across a realistic order quantity", () => {
    expect(multiplyMoney("0.000001", 1_000_000)).toBe("1")
  })

  it("handles ordinary two-decimal prices without surprises", () => {
    expect(multiplyMoney("38", 10)).toBe("380")
    expect(multiplyMoney("36.5", 1000)).toBe("36500")
  })

  it("treats a missing price as zero rather than throwing", () => {
    // A replenishment run must not stop because one mapping has no price; the
    // suggestion carries `no_price` as an exclusion reason instead.
    expect(multiplyMoney(null, 100)).toBe("0")
    expect(multiplyMoney(undefined, 100)).toBe("0")
  })
})

describe("sumMoney", () => {
  it("adds exactly, without float drift", () => {
    // 0.1 + 0.2 is the canonical float failure.
    expect(sumMoney(["0.1", "0.2"])).toBe("0.3")
  })

  it("sums a basket of six-decimal line values", () => {
    expect(sumMoney(["9999.998", "0.000002", "1"])).toBe("10000.998002")
  })

  it("keeps a long basket exact where repeated float addition drifts", () => {
    // Twenty lines at 0.1 is 2 exactly. Floats land on 1.9999999999999998.
    const lines = Array.from({ length: 20 }, () => "0.1")
    expect(sumMoney(lines)).toBe("2")
    expect(lines.reduce((sum, v) => sum + Number(v), 0)).not.toBe(2)
  })

  it("is zero for an empty basket", () => {
    expect(sumMoney([])).toBe("0")
  })
})

describe("toMoney", () => {
  it("accepts the shapes a bigNumber column round-trips as", () => {
    expect(toMoney("9.999998")).toBe("9.999998")
    expect(toMoney(38)).toBe("38")
    expect(toMoney({ value: "36.5" })).toBe("36.5")
  })

  it("falls back to zero on null and unparseable input", () => {
    expect(toMoney(null)).toBe(ZERO)
    expect(toMoney("")).toBe(ZERO)
    expect(toMoney("not a price")).toBe(ZERO)
  })
})

describe("compareMoney", () => {
  it("orders amounts that floats would call equal", () => {
    expect(compareMoney("9999.998", "9999.997999999999")).toBe(1)
  })

  it("reports equality exactly", () => {
    expect(compareMoney("36.000000", "36")).toBe(0)
  })

  it("drives the budget check", () => {
    // The comparison that decides whether a run is over budget — it must not
    // trip on a rounding artefact.
    expect(isGreater("10000.000001", "10000")).toBe(true)
    expect(isGreater("10000", "10000")).toBe(false)
  })
})

describe("formatMoney", () => {
  it("rounds for display only", () => {
    // Two decimals is what a person reads; the stored value keeps every digit.
    expect(formatMoney("9999.998")).toContain("10,000")
    expect(multiplyMoney("9.999998", 1000)).toBe("9999.998")
  })
})
