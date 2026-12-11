/**
 * Unit tests — depletion projection and order dates (F5.1 §4.4, Phase 2).
 *
 * The spec worked this example by hand precisely because the FRD's formula gets
 * it wrong, so the worked example is reproduced here as a test rather than
 * paraphrased. Dates are fixed UTC literals — a projection that depends on the
 * machine's timezone is one that fails in CI and passes locally.
 */

import {
  computeOrderDates,
  daysBetween,
  daysUntilNextSlot,
  demandForDay,
  lastSlotOnOrBefore,
  projectDepletion,
  startOfDay,
  weekdayOf,
  type Weekday,
} from "../replenishment-projection"

/** 2026-09-01 is a Tuesday. */
const utc = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`)

describe("date helpers", () => {
  it("normalises to the day, discarding the time", () => {
    // A window measured from raw timestamps produced 29 days where 30 were
    // asked for, because the ends were taken at different times of day.
    expect(startOfDay(new Date("2026-09-01T23:59:59.999Z")).toISOString()).toBe(
      "2026-09-01T00:00:00.000Z"
    )
  })

  it("counts whole days regardless of the time of day on either end", () => {
    expect(
      daysBetween(new Date("2026-09-01T18:00:00Z"), new Date("2026-09-30T02:00:00Z"))
    ).toBe(29)
  })

  it("names the weekday", () => {
    expect(weekdayOf(utc("2026-09-01"))).toBe("tue")
    expect(weekdayOf(utc("2026-09-07"))).toBe("mon")
  })
})

describe("demandForDay", () => {
  const day = utc("2026-09-10")

  it("is the mean when no override applies", () => {
    expect(demandForDay(day, 20, [])).toBe(20)
  })

  it("ignores an override outside its window", () => {
    expect(
      demandForDay(day, 20, [
        {
          date_from: utc("2026-09-01"),
          date_to: utc("2026-09-05"),
          multiplier_bps: 20_000,
          absolute_delta: null,
        },
      ])
    ).toBe(20)
  })

  it("applies a multiplier in basis points", () => {
    // 10000 = 1.0×. The column is an integer and cannot hold 1.5.
    expect(
      demandForDay(day, 20, [
        {
          date_from: utc("2026-09-08"),
          date_to: utc("2026-09-12"),
          multiplier_bps: 15_000,
          absolute_delta: null,
        },
      ])
    ).toBe(30)
  })

  it("includes the boundary days of the window", () => {
    const override = {
      date_from: utc("2026-09-10"),
      date_to: utc("2026-09-10"),
      multiplier_bps: 20_000,
      absolute_delta: null,
    }
    expect(demandForDay(day, 20, [override])).toBe(40)
  })

  it("adds the absolute delta AFTER the multiplier, never through it", () => {
    // "Double the demand" and "plus a known 50-unit order" are two different
    // claims. Multiplying the measured bulk figure would inflate a real number.
    expect(
      demandForDay(day, 20, [
        {
          date_from: utc("2026-09-08"),
          date_to: utc("2026-09-12"),
          multiplier_bps: 20_000,
          absolute_delta: 50,
        },
      ])
    ).toBe(90)
  })

  it("never returns negative demand", () => {
    // Negative demand is stock appearing from nowhere.
    expect(
      demandForDay(day, 20, [
        {
          date_from: utc("2026-09-08"),
          date_to: utc("2026-09-12"),
          multiplier_bps: null,
          absolute_delta: -100,
        },
      ])
    ).toBe(0)
  })
})

describe("projectDepletion", () => {
  const base = {
    start_date: utc("2026-09-01"),
    opening_position: 200,
    mean_daily_demand: 20,
    safety_stock: 40,
    scheduled_receipts: [],
    overrides: [],
  }

  it("finds the first day the position falls below safety stock", () => {
    // 200 − 20/day; below 40 once position reaches 20, on day 9 (the 10th).
    const result = projectDepletion(base)
    expect(result.depletion_date?.toISOString()).toBe("2026-09-09T00:00:00.000Z")
    expect(result.days_of_cover).toBe(8)
  })

  it("stops walking at the first breach", () => {
    // Continuing would model a business that keeps selling from an empty shelf.
    const result = projectDepletion(base)
    expect(result.timeline[result.timeline.length - 1].below_safety_stock).toBe(
      true
    )
    expect(result.timeline.filter((d) => d.below_safety_stock)).toHaveLength(1)
  })

  it("pushes depletion out when a receipt is scheduled", () => {
    const withReceipt = projectDepletion({
      ...base,
      scheduled_receipts: [{ expected_at: utc("2026-09-05"), quantity: 100 }],
    })
    const without = projectDepletion(base)
    expect(withReceipt.days_of_cover).toBeGreaterThan(without.days_of_cover!)
  })

  it("applies receipts BEFORE demand on the same day", () => {
    // Otherwise every delivery day shows a phantom stockout and every order
    // date moves a day earlier for no reason.
    const result = projectDepletion({
      ...base,
      opening_position: 25,
      safety_stock: 10,
      scheduled_receipts: [{ expected_at: utc("2026-09-01"), quantity: 100 }],
    })
    // Day one: 25 + 100 − 20 = 105, comfortably above 10.
    expect(result.timeline[0].position).toBe(105)
    expect(result.timeline[0].below_safety_stock).toBe(false)
  })

  it("sums two receipts landing on the same day", () => {
    const result = projectDepletion({
      ...base,
      scheduled_receipts: [
        { expected_at: utc("2026-09-03"), quantity: 40 },
        // Mid-afternoon: it must land in the same bucket as the midnight one.
        { expected_at: new Date("2026-09-03T14:00:00.000Z"), quantity: 60 },
      ],
    })
    const third = result.timeline.find(
      (day) => day.date.toISOString() === "2026-09-03T00:00:00.000Z"
    )
    expect(third?.receipts).toBe(100)
  })

  it("brings depletion forward when an override lifts demand", () => {
    const result = projectDepletion({
      ...base,
      overrides: [
        {
          date_from: utc("2026-09-01"),
          date_to: utc("2026-09-30"),
          multiplier_bps: 40_000,
          absolute_delta: null,
        },
      ],
    })
    expect(result.days_of_cover).toBeLessThan(8)
  })

  it("reports no depletion when demand is zero", () => {
    const result = projectDepletion({ ...base, mean_daily_demand: 0 })
    expect(result.depletion_date).toBeNull()
    expect(result.days_of_cover).toBeNull()
  })

  it("reports depletion on day one when already below safety stock", () => {
    const result = projectDepletion({ ...base, opening_position: 30 })
    expect(result.days_of_cover).toBe(0)
  })

  it("respects the horizon rather than walking forever", () => {
    const result = projectDepletion({
      ...base,
      mean_daily_demand: 0.01,
      horizon_days: 30,
    })
    expect(result.depletion_date).toBeNull()
    expect(result.timeline).toHaveLength(30)
  })
})

describe("calendar helpers", () => {
  const monThu: Weekday[] = ["mon", "thu"]

  it("returns zero when today is itself a slot", () => {
    expect(daysUntilNextSlot(utc("2026-09-07"), monThu)).toBe(0)
  })

  it("counts forward to the next accepting day", () => {
    // Tuesday the 1st → Thursday the 3rd.
    expect(daysUntilNextSlot(utc("2026-09-01"), monThu)).toBe(2)
  })

  it("returns null with no calendar, rather than pretending it is daily", () => {
    // Silently assuming daily ordering is the under-buffer the FRD warns about.
    expect(daysUntilNextSlot(utc("2026-09-01"), null)).toBeNull()
    expect(daysUntilNextSlot(utc("2026-09-01"), [])).toBeNull()
  })

  it("searches BACKWARDS for the last slot on or before a date", () => {
    // Wednesday the 2nd → Monday the 31st of August.
    expect(lastSlotOnOrBefore(utc("2026-09-02"), monThu)?.toISOString()).toBe(
      "2026-08-31T00:00:00.000Z"
    )
  })

  it("returns the date itself when it is already a slot", () => {
    expect(lastSlotOnOrBefore(utc("2026-09-03"), monThu)?.toISOString()).toBe(
      "2026-09-03T00:00:00.000Z"
    )
  })
})

describe("computeOrderDates", () => {
  it("reproduces the spec's worked example", () => {
    // L = 7, T = 1, vendor orders Mon/Thu, depletion on the 30th.
    // latest_safe = 30 − 8 = the 22nd, a Tuesday in September 2026.
    // The last accepting slot on or before it is Monday the 21st.
    const result = computeOrderDates({
      depletion_date: utc("2026-09-30"),
      lead_time_days: 7,
      transit_days: 1,
      order_calendar: ["mon", "thu"],
      today: utc("2026-09-01"),
      mean_daily_demand: 20,
    })

    expect(result.latest_safe_order_date?.toISOString()).toBe(
      "2026-09-22T00:00:00.000Z"
    )
    expect(result.recommended_order_date?.toISOString()).toBe(
      "2026-09-21T00:00:00.000Z"
    )
    expect(result.is_overdue).toBe(false)
  })

  it("subtracts L + T, NOT the protection period", () => {
    // The FRD's latest_safe = depletion − P double-counts R: R is already in
    // the reorder point, which decides whether to order, not when.
    const result = computeOrderDates({
      depletion_date: utc("2026-09-30"),
      lead_time_days: 7,
      transit_days: 1,
      order_calendar: null,
      today: utc("2026-09-01"),
      mean_daily_demand: 20,
    })
    // With R = 3 folded in it would be the 19th. It must be the 22nd.
    expect(result.latest_safe_order_date?.toISOString()).toBe(
      "2026-09-22T00:00:00.000Z"
    )
  })

  it("labels the assumption when the vendor has no calendar", () => {
    const result = computeOrderDates({
      depletion_date: utc("2026-09-30"),
      lead_time_days: 7,
      transit_days: 1,
      order_calendar: null,
      today: utc("2026-09-01"),
      mean_daily_demand: 20,
    })
    expect(result.order_calendar_assumed).toBe(true)
    expect(result.recommended_order_date?.toISOString()).toBe(
      "2026-09-22T00:00:00.000Z"
    )
  })

  it("never rounds FORWARD to a slot after the safe date", () => {
    // A slot after the latest safe date is too late by definition; rounding to
    // it would place the order late while reporting that it was on time.
    const result = computeOrderDates({
      depletion_date: utc("2026-09-30"),
      lead_time_days: 7,
      transit_days: 1,
      order_calendar: ["wed"],
      today: utc("2026-09-01"),
      mean_daily_demand: 20,
    })
    expect(
      result.recommended_order_date!.getTime()
    ).toBeLessThanOrEqual(result.latest_safe_order_date!.getTime())
  })

  it("flags an overdue order with the shortfall in days AND units", () => {
    const result = computeOrderDates({
      depletion_date: utc("2026-09-10"),
      lead_time_days: 7,
      transit_days: 1,
      order_calendar: null,
      today: utc("2026-09-05"),
      mean_daily_demand: 20,
    })
    // latest_safe = 10 − 8 = the 2nd; today is the 5th.
    expect(result.is_overdue).toBe(true)
    expect(result.days_overdue).toBe(3)
    expect(result.shortfall_units).toBe(60)
  })

  it("returns nulls, not a date, when nothing depletes", () => {
    const result = computeOrderDates({
      depletion_date: null,
      lead_time_days: 7,
      transit_days: 1,
      order_calendar: ["mon"],
      today: utc("2026-09-01"),
      mean_daily_demand: 20,
    })
    expect(result.recommended_order_date).toBeNull()
    expect(result.is_overdue).toBe(false)
    expect(result.shortfall_units).toBe(0)
  })
})
