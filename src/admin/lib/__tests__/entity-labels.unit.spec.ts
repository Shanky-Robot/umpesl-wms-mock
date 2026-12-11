/**
 * Unit tests — id-to-name resolution.
 *
 * The behaviour worth pinning is the DEGRADATION. A screen that blanks when a
 * lookup fails reads as broken; one that falls back to the id reads as missing
 * configuration, and only one of those sends someone looking in the right
 * place. The pure helpers are tested here; the fetching is exercised by the
 * screens.
 */

import { clearLabelCache, labelFor, loadLabels, routeFor } from "../entity-labels"

describe("labelFor", () => {
  const map = new Map([
    ["user_1", { label: "Mark Cotta <mark@cidroy.com>", code: "mark@cidroy.com" }],
    ["sloc_1", { label: "SEED Central Warehouse", code: "" }],
  ])

  it("returns the name when one is known", () => {
    expect(labelFor(map, "user_1")).toBe("Mark Cotta <mark@cidroy.com>")
  })

  it("falls back to the id, never to a blank", () => {
    // An empty cell reads as a bug; an id reads as missing configuration.
    expect(labelFor(map, "sloc_missing")).toBe("sloc_missing")
  })

  it("falls back to the id when the map failed to load at all", () => {
    expect(labelFor(undefined, "vend_9")).toBe("vend_9")
  })

  it("shows an em dash for an absent reference", () => {
    // Distinct from an unresolved one: nothing was referenced, so there is
    // nothing to look up and nothing is wrong.
    expect(labelFor(map, null)).toBe("—")
    expect(labelFor(map, undefined)).toBe("—")
    expect(labelFor(map, "")).toBe("—")
  })
})

describe("routeFor", () => {
  it("links each kind to its own screen", () => {
    expect(routeFor("vendor", "vend_1")).toBe("/vendors/vend_1")
    expect(routeFor("location", "sloc_1")).toBe("/locations/sloc_1")
    expect(routeFor("item", "iitem_1")).toBe("/items?item=iitem_1")
    expect(routeFor("user", "user_1")).toContain("user_1")
  })
})

describe("loadLabels — caching", () => {
  const fetchMock = jest.fn()

  beforeEach(() => {
    clearLabelCache()
    fetchMock.mockReset()
    global.fetch = fetchMock as unknown as typeof fetch
  })

  it("issues ONE request however many callers ask at once", async () => {
    // Twenty rows mounting together must not fire twenty requests. The promise
    // is cached, not just the result.
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ vendors: [{ id: "v1", name: "Staples" }] }),
    })

    const results = await Promise.all(
      Array.from({ length: 20 }, () => loadLabels("vendor"))
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(results[0].get("v1")?.label).toBe("Staples")
    expect(results[19]).toBe(results[0])
  })

  it("degrades to an empty map when the request fails", async () => {
    // A failed lookup shows ids; it must not break the screen that asked.
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) })

    const map = await loadLabels("vendor")
    expect(map.size).toBe(0)
    expect(labelFor(map, "v1")).toBe("v1")
  })

  it("degrades to an empty map when the request throws", async () => {
    fetchMock.mockRejectedValue(new Error("offline"))
    await expect(loadLabels("user")).resolves.toEqual(new Map())
  })

  it("re-fetches after the cache is cleared", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ vendors: [] }),
    })

    await loadLabels("vendor")
    clearLabelCache("vendor")
    await loadLabels("vendor")

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("prefers a SKU over a title for items", () => {
    // Two screens disagreeing on how an item is named is the same class of
    // problem as showing its id.
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        inventory_items: [
          { id: "i1", sku: "RICE-25KG", title: "Rice 25kg sack" },
          { id: "i2", sku: null, title: "Unnamed thing" },
        ],
      }),
    })

    return loadLabels("item").then((map) => {
      expect(map.get("i1")?.label).toBe("RICE-25KG")
      expect(map.get("i2")?.label).toBe("Unnamed thing")
    })
  })
})
