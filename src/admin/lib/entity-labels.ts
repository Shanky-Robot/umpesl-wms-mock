/**
 * Resolve an id to something a person can read.
 *
 * **Why this is shared rather than per-screen.** Every screen was building its
 * own `Map` from a list fetch, which meant any screen where someone forgot
 * rendered a raw ULID. Stock on Hand showed `sloc_01KZDJ2MKVSVRXVFKMW7X2Y7XW`
 * as a location for weeks; the indent detail still shows an id for "Requested
 * by". Those are the same bug twice, and there will be a third as long as the
 * convention lives in each screen's head rather than in one place.
 *
 * **Resolution always degrades, never blanks.** Name, then code, then the id
 * itself. An id is a poor answer to "where is this?", but an empty cell reads
 * as a bug while an id reads as missing configuration — and one of those sends
 * someone looking in the right place.
 *
 * Caching is per page load and deliberately crude: these are small reference
 * sets read many times by many components, and a stale name for the length of
 * one visit is a fair trade for not re-fetching the vendor list on every row.
 */

import { userLabel } from "./fetch-user-options"

export type EntityKind = "user" | "location" | "vendor" | "item"

interface LabelEntry {
  label: string
  /** Secondary identifier — a location code, a vendor code. Blank when none. */
  code: string
}

type LabelMap = Map<string, LabelEntry>

/**
 * In-flight and completed fetches, keyed by kind.
 *
 * The PROMISE is cached, not just the result: twenty rows mounting at once
 * would otherwise each fire their own request before the first resolved.
 */
const cache = new Map<EntityKind, Promise<LabelMap>>()

interface Source {
  url: string
  /** Where the array sits on the response body. */
  collection: string
  toEntry(row: Record<string, unknown>): [string, LabelEntry] | null
}

const text = (value: unknown): string =>
  value == null ? "" : String(value)

const SOURCES: Record<EntityKind, Source> = {
  user: {
    url: "/admin/users?limit=1000",
    collection: "users",
    toEntry: (row) => {
      const id = text(row.id)
      if (!id) return null
      // Reuses the label format the invite and role screens already use, so a
      // user is named identically wherever they appear.
      return [id, { label: userLabel(row as never), code: text(row.email) }]
    },
  },
  location: {
    // Medusa's own list, not `/admin/locations` — the POM route returns only
    // locations that have a distribution profile, and stock can sit anywhere
    // Medusa knows about. That gap is exactly what produced raw ULIDs before.
    url: "/admin/stock-locations?limit=500",
    collection: "stock_locations",
    toEntry: (row) => {
      const id = text(row.id)
      return id ? [id, { label: text(row.name) || id, code: "" }] : null
    },
  },
  vendor: {
    url: "/admin/vendors?limit=1000",
    collection: "vendors",
    toEntry: (row) => {
      const id = text(row.id)
      return id
        ? [id, { label: text(row.name) || id, code: text(row.vendor_code) }]
        : null
    },
  },
  item: {
    url: "/admin/inventory-items?limit=1000",
    collection: "inventory_items",
    toEntry: (row) => {
      const id = text(row.id)
      if (!id) return null
      return [id, { label: text(row.sku) || text(row.title) || id, code: "" }]
    },
  },
}

/** Load and cache the label map for one kind. */
export function loadLabels(kind: EntityKind): Promise<LabelMap> {
  const cached = cache.get(kind)
  if (cached) {
    return cached
  }

  const source = SOURCES[kind]
  const pending = (async (): Promise<LabelMap> => {
    const map: LabelMap = new Map()
    try {
      const response = await fetch(source.url, { credentials: "include" })
      if (!response.ok) {
        // Cached as an empty map rather than rethrowing: a failed lookup must
        // degrade to showing ids, not break the screen that asked.
        return map
      }
      const data = await response.json()
      for (const row of (data[source.collection] ?? []) as Record<
        string,
        unknown
      >[]) {
        const entry = source.toEntry(row)
        if (entry) {
          map.set(entry[0], entry[1])
        }
      }
    } catch {
      // Same reasoning as above.
    }
    return map
  })()

  cache.set(kind, pending)
  return pending
}

/** Forget everything, so the next read re-fetches. For after a mutation. */
export function clearLabelCache(kind?: EntityKind): void {
  if (kind) {
    cache.delete(kind)
  } else {
    cache.clear()
  }
}

/**
 * The display string for one id, given an already-loaded map.
 *
 * Pure, so the fallback order is testable without a network.
 */
export function labelFor(
  map: LabelMap | undefined,
  id: string | null | undefined
): string {
  if (!id) {
    return "—"
  }
  const entry = map?.get(id)
  return entry?.label || id
}

/** The route a reference should link to, or null when the kind has no screen. */
export function routeFor(kind: EntityKind, id: string): string | null {
  switch (kind) {
    case "vendor":
      return `/vendors/${id}`
    case "location":
      return `/locations/${id}`
    case "item":
      return `/items?item=${id}`
    case "user":
      // Users live under the Access console, which is settings-scoped.
      return `/settings/access/identities/${id}`
    default:
      return null
  }
}
