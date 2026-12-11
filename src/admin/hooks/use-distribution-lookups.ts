import { useCallback, useEffect, useState } from "react"

/**
 * Name lookups for distribution screens (F4.2).
 *
 * Indents, GRNs, movements and suggestions all carry ids — `store_location_id`,
 * `inventory_item_id` — and every one of those screens has to render a name.
 * Fetching the two reference lists once per page and sharing the maps beats
 * resolving names row by row, which at a page of 50 movements would be 50
 * requests to display one column.
 *
 * Deliberately not cached across mounts: these lists are small, and a stale
 * location name on a screen where someone has just renamed a store is a worse
 * trade than one extra request per page visit.
 */

export interface DistributionLocation {
  id: string
  stock_location_id: string
  location_type: "warehouse" | "store"
  code: string
  parent_location_id: string | null
  is_active: boolean
  name?: string
}

export interface DistributionItem {
  id: string
  sku: string | null
  title: string | null
}

interface Lookups {
  locations: DistributionLocation[]
  warehouses: DistributionLocation[]
  stores: DistributionLocation[]
  items: DistributionItem[]
  /** Falls back to the id, so a missing name never renders as blank. */
  locationName: (stockLocationId: string) => string
  itemName: (inventoryItemId: string) => string
  loading: boolean
  error: string | null
  refresh: () => void
}

/**
 * `/admin/locations` returns the POM profile plus the Medusa stock location, so
 * the human-readable name lives one level down.
 */
interface LocationResponse {
  locations?: (DistributionLocation & {
    stock_location?: { name?: string } | null
  })[]
}

interface InventoryItemsResponse {
  inventory_items?: DistributionItem[]
}

export function useDistributionLookups(): Lookups {
  const [locations, setLocations] = useState<DistributionLocation[]>([])
  const [items, setItems] = useState<DistributionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchLookups = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [locationRes, itemRes] = await Promise.all([
        fetch("/admin/locations?limit=200", { credentials: "include" }),
        fetch("/admin/inventory-items?limit=500", { credentials: "include" }),
      ])

      if (!locationRes.ok) {
        throw new Error("Could not load locations")
      }

      const locationData: LocationResponse = await locationRes.json()
      setLocations(
        (locationData.locations ?? []).map((location) => ({
          ...location,
          name: location.stock_location?.name ?? location.code,
        }))
      )

      // Item names are a nicety, not a requirement — a screen that renders SKUs
      // as ids is still usable, so this failure is not fatal to the page.
      if (itemRes.ok) {
        const itemData: InventoryItemsResponse = await itemRes.json()
        setItems(itemData.inventory_items ?? [])
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load reference data")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLookups()
  }, [fetchLookups])

  const locationName = useCallback(
    (stockLocationId: string): string => {
      const match = locations.find((l) => l.stock_location_id === stockLocationId)
      return match?.name ?? match?.code ?? stockLocationId
    },
    [locations]
  )

  const itemName = useCallback(
    (inventoryItemId: string): string => {
      const match = items.find((i) => i.id === inventoryItemId)
      return match?.sku ?? match?.title ?? inventoryItemId
    },
    [items]
  )

  return {
    locations,
    warehouses: locations.filter((l) => l.location_type === "warehouse"),
    stores: locations.filter((l) => l.location_type === "store"),
    items,
    locationName,
    itemName,
    loading,
    error,
    refresh: fetchLookups,
  }
}
