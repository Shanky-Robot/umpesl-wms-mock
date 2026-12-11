import type { DataTableFilteringState } from "@medusajs/ui"

/**
 * Apply a `DataTable` filter state to rows in the browser.
 *
 * The pattern copied from the purchase-orders page handled only bare strings and
 * `$eq`, and returned `true` for everything else — so a select filter that
 * emitted an array, or any date filter, silently matched every row. A filter
 * that appears to work and does nothing is worse than one that is obviously
 * missing, because the user trusts the result.
 *
 * Shapes the toolbar actually emits:
 * - text     → `"substring"`
 * - select   → `{ $eq: value }`, a bare value, or `["a", "b"]` for multi-select
 * - number   → `{ $gt, $gte, $lt, $lte }`
 * - date     → `{ $gte, $lte }` or `{ $from, $to }` as ISO strings
 */

type FilterValue = DataTableFilteringState[string]

/** Read a field, tolerating rows typed loosely by the caller. */
function read(row: unknown, field: string): unknown {
  return (row as Record<string, unknown>)[field]
}

function asTime(value: unknown): number | null {
  if (value == null) return null
  const time = new Date(value as string | number | Date).getTime()
  return Number.isNaN(time) ? null : time
}

/** One field's predicate. Unknown shapes EXCLUDE rather than match everything. */
function matches(cell: unknown, filter: FilterValue): boolean {
  if (filter == null || filter === "") {
    return true
  }

  if (Array.isArray(filter)) {
    // Multi-select: an empty selection means "no constraint", not "match none".
    return filter.length === 0 || filter.map(String).includes(String(cell))
  }

  if (typeof filter === "string" || typeof filter === "number" || typeof filter === "boolean") {
    return String(cell ?? "")
      .toLowerCase()
      .includes(String(filter).toLowerCase())
  }

  if (typeof filter === "object") {
    const operators = filter as Record<string, unknown>

    if ("$eq" in operators) {
      return String(cell ?? "").toLowerCase() === String(operators.$eq).toLowerCase()
    }
    if ("$in" in operators && Array.isArray(operators.$in)) {
      return operators.$in.map(String).includes(String(cell))
    }

    // Ranges. Dates and numbers share the operators, so the cell decides which
    // comparison applies — a date column must not be compared with Number().
    const cellTime = asTime(cell)
    const isDateComparison =
      cellTime !== null && typeof cell === "string" && Number.isNaN(Number(cell))

    const lower = operators.$gte ?? operators.$from ?? operators.$gt
    const upper = operators.$lte ?? operators.$to ?? operators.$lt
    const exclusiveLower = "$gt" in operators && !("$gte" in operators)
    const exclusiveUpper = "$lt" in operators && !("$lte" in operators)

    if (lower === undefined && upper === undefined) {
      // An operator object we do not understand. Excluding is the safer
      // default: a visibly empty table prompts a bug report, a full one does not.
      return false
    }

    const value = isDateComparison ? cellTime : Number(cell)
    if (value === null || Number.isNaN(value)) {
      return false
    }

    if (lower !== undefined) {
      const bound = isDateComparison ? asTime(lower) : Number(lower)
      if (bound === null || Number.isNaN(bound)) return false
      if (exclusiveLower ? value <= bound : value < bound) return false
    }

    if (upper !== undefined) {
      const bound = isDateComparison ? asTime(upper) : Number(upper)
      if (bound === null || Number.isNaN(bound)) return false
      // An upper date bound means "up to the end of that day", or filtering
      // to today would exclude everything recorded today.
      const adjusted =
        isDateComparison && typeof upper === "string" && upper.length <= 10
          ? bound + 86_399_999
          : bound
      if (exclusiveUpper ? value >= adjusted : value > adjusted) return false
    }

    return true
  }

  return false
}

/**
 * Filter, search and sort rows for a `DataTable` whose data is already in memory.
 *
 * @param searchFields Fields the toolbar's search box looks at.
 */
export function applyTableFilters<T>(
  rows: T[],
  options: {
    search: string
    searchFields: (keyof T & string)[]
    filtering: DataTableFilteringState
    sorting: { id: string; desc: boolean } | null
  }
): T[] {
  let result = [...rows]

  const term = options.search.trim().toLowerCase()
  if (term) {
    result = result.filter((row) =>
      options.searchFields.some((field) =>
        String(read(row, field) ?? "")
          .toLowerCase()
          .includes(term)
      )
    )
  }

  for (const [field, filter] of Object.entries(options.filtering)) {
    result = result.filter((row) => matches(read(row, field), filter))
  }

  if (options.sorting) {
    const { id, desc } = options.sorting
    result.sort((a, b) => {
      const left = read(a, id)
      const right = read(b, id)

      const leftTime = asTime(left)
      const rightTime = asTime(right)
      const bothDates =
        leftTime !== null &&
        rightTime !== null &&
        typeof left === "string" &&
        Number.isNaN(Number(left))

      const cmp = bothDates
        ? leftTime - rightTime
        : String(left ?? "").localeCompare(String(right ?? ""), undefined, {
            numeric: true,
          })

      return desc ? -cmp : cmp
    })
  }

  return result
}
