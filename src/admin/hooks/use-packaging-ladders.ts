import { useEffect, useMemo, useState } from "react"

import type { PackagingRung } from "../../modules/pom/packaging"

/**
 * Ladders for a set of inventory items, keyed by item id (F6.2).
 *
 * **One request for the whole page.** Every screen adopting `<Quantity>` needs
 * the ladder for each row it renders, and a per-row fetch turns a 25-row table
 * into 25 round trips before a single number appears.
 *
 * **Failure is silent by design.** If the ladders cannot be loaded, the map is
 * empty and every `<Quantity>` falls back to the bare number the screen showed
 * before this existed. A stock figure is still true without its pack equivalent;
 * blocking the table on a decoration would be the wrong trade.
 */

interface LadderRow {
  inventory_item_id: string
  packaging_unit_id: string
  tier: number
  conversion_factor: number
  unit: { code: string; name: string } | null
}

export function usePackagingLadders(
  inventoryItemIds: string[]
): Record<string, PackagingRung[]> {
  const [rows, setRows] = useState<LadderRow[]>([])

  // Sorted and joined so the effect re-runs on membership change, not on every
  // re-render that happens to produce a new array instance.
  const key = useMemo(
    () => [...new Set(inventoryItemIds.filter(Boolean))].sort().join(","),
    [inventoryItemIds]
  )

  useEffect(() => {
    if (!key) {
      setRows([])
      return
    }

    let cancelled = false
    void (async () => {
      try {
        const response = await fetch(
          `/admin/product-packaging?inventory_item_ids=${encodeURIComponent(key)}`,
          { credentials: "include" }
        )
        if (!response.ok) {
          throw new Error("ladders unavailable")
        }
        const body = await response.json()
        if (!cancelled) {
          setRows(body.product_packaging ?? [])
        }
      } catch {
        if (!cancelled) {
          setRows([])
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [key])

  return useMemo(() => {
    const byItem: Record<string, PackagingRung[]> = {}
    for (const row of rows) {
      const rung: PackagingRung = {
        packaging_unit_id: row.packaging_unit_id,
        unit_code: row.unit?.name ?? row.unit?.code ?? row.packaging_unit_id,
        tier: row.tier,
        conversion_factor: row.conversion_factor,
      }
      ;(byItem[row.inventory_item_id] ??= []).push(rung)
    }
    return byItem
  }, [rows])
}
