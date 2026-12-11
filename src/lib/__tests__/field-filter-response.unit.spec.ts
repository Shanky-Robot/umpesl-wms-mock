/**
 * Field filtering must reach every record in a response, whatever key the
 * route uses. Regression for F4.1 SC-2: `{ vendor_items: [...] }` was passed
 * through unfiltered, so a store user received `vendor_item.unit_price`.
 */

import {
  filterResponseRecords,
  type FilteredRecord,
  type RecordFilters,
} from "../field-filter-response"

/** A filter that hides `unit_price` — the deny-list behaviour UAM has. */
function hideUnitPrice(): RecordFilters & {
  filterArray: jest.Mock
  filterOne: jest.Mock
} {
  const one = (record: Record<string, unknown>): FilteredRecord => {
    const { unit_price: _hidden, ...rest } = record
    return {
      data: rest,
      hiddenFields: "unit_price" in record ? ["unit_price"] : [],
      maskedFields: [],
      viewOnlyFields: Object.keys(rest),
      editableFields: [],
    }
  }
  return {
    filterArray: jest.fn(async (records: Record<string, unknown>[]) =>
      records.map(one)
    ),
    filterOne: jest.fn(async (record: Record<string, unknown>) => one(record)),
  }
}

describe("filterResponseRecords", () => {
  it("filters a resource-named list key (SC-2 regression: vendor_items)", async () => {
    const filters = hideUnitPrice()
    const out = (await filterResponseRecords(
      {
        vendor_items: [
          { id: "vi_1", vendor_id: "v_1", unit_price: 1000 },
          { id: "vi_2", vendor_id: "v_2", unit_price: 1200 },
        ],
        count: 2,
        limit: 50,
      },
      filters
    )) as Record<string, unknown>

    expect(out.vendor_items).toEqual([
      { id: "vi_1", vendor_id: "v_1" },
      { id: "vi_2", vendor_id: "v_2" },
    ])
    expect(out.count).toBe(2)
    expect(out.limit).toBe(50)
    expect(out._fieldMeta).toMatchObject({ hiddenFields: ["unit_price"] })
  })

  it("filters a resource-named single record (e.g. { grn: {...} })", async () => {
    const filters = hideUnitPrice()
    const out = (await filterResponseRecords(
      { grn: { id: "grn_1", status: "dispatched", unit_price: 5 } },
      filters
    )) as Record<string, unknown>

    expect(out.grn).toEqual({ id: "grn_1", status: "dispatched" })
    expect(filters.filterOne).toHaveBeenCalledTimes(1)
  })

  it("still filters the legacy shapes: bare arrays and { data } / { items }", async () => {
    const filters = hideUnitPrice()
    expect(
      await filterResponseRecords([{ id: "a", unit_price: 1 }], filters)
    ).toEqual([{ id: "a" }])

    const wrapped = (await filterResponseRecords(
      { data: [{ id: "a", unit_price: 1 }], count: 1 },
      filters
    )) as Record<string, unknown>
    expect(wrapped.data).toEqual([{ id: "a" }])
  })

  it("leaves scalars, empty lists and non-record objects untouched", async () => {
    const filters = hideUnitPrice()
    const body = {
      indents: [],
      count: 0,
      error: { code: "X", message: "m" },
      tags: ["a", "b"],
    }
    const out = await filterResponseRecords(body, filters)

    expect(out).toEqual(body)
    expect(filters.filterArray).not.toHaveBeenCalled()
    expect(filters.filterOne).not.toHaveBeenCalled()
  })

  it("passes non-object payloads through", async () => {
    const filters = hideUnitPrice()
    expect(await filterResponseRecords("ok", filters)).toBe("ok")
    expect(await filterResponseRecords(null, filters)).toBeNull()
  })

  it("propagates a filter failure so the middleware can fail closed", async () => {
    const filters: RecordFilters = {
      filterArray: async () => {
        throw new Error("uam down")
      },
      filterOne: async () => {
        throw new Error("uam down")
      },
    }
    await expect(
      filterResponseRecords({ vendor_items: [{ id: "vi_1" }] }, filters)
    ).rejects.toThrow("uam down")
  })
})
