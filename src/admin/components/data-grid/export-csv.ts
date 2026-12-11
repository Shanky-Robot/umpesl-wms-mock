import type { FilterModel } from "ag-grid-community"
import type { SortModel } from "./useServerGrid"

// ── Types ────────────────────────────────────────────────────────────────────

export interface CsvColumnDef<T> {
  /** Header label in the CSV */
  header: string
  /** Field key on the row object */
  field: keyof T
  /** Optional formatter — receives the raw value and returns the CSV string */
  format?: (value: T[keyof T], row: T) => string
}

// ── CSV Download ─────────────────────────────────────────────────────────────

/**
 * Convert rows to CSV and trigger a browser download.
 *
 * @example
 * ```ts
 * downloadCsv(roles, [
 *   { header: "Name",   field: "name" },
 *   { header: "Status", field: "is_active", format: (v) => v ? "Active" : "Inactive" },
 * ], "roles.csv")
 * ```
 */
export function downloadCsv<T>(
  rows: T[],
  columns: CsvColumnDef<T>[],
  filename: string,
) {
  const headers = columns.map((c) => c.header)
  const csvRows = [headers.join(",")]

  for (const row of rows) {
    const values = columns.map((col) => {
      const raw = row[col.field]
      const val = col.format ? col.format(raw, row) : String(raw ?? "")
      return val.includes(",") || val.includes('"') || val.includes("\n")
        ? `"${val.replace(/"/g, '""')}"`
        : val
    })
    csvRows.push(values.join(","))
  }

  const blob = new Blob([csvRows.join("\n")], {
    type: "text/csv;charset=utf-8;",
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

// ── Export All ────────────────────────────────────────────────────────────────

export interface ExportAllConfig<T> {
  /** API endpoint (e.g. "/admin/roles") */
  endpoint: string
  /** CSV column definitions */
  columns: CsvColumnDef<T>[]
  /** Output filename */
  filename: string
  /** Current sort model from useServerGrid */
  sortModel: SortModel[]
  /** Current filter model from useServerGrid */
  filterModel: FilterModel
  /**
   * How to encode filters into query params.
   * - `"gridFilter"` (default) — JSON-encodes the whole filter model.
   * - A function — same as useServerGrid's filterStrategy.
   */
  filterStrategy?:
    | "gridFilter"
    | ((filterModel: FilterModel) => Record<string, string>)
}

/**
 * Fetch ALL rows matching the current sort/filter and export as CSV.
 * Sends `pageSize=10000` to bypass pagination on the server.
 *
 * @example
 * ```ts
 * await exportAllToCsv({
 *   endpoint: "/admin/roles",
 *   columns: CSV_COLUMNS,
 *   filename: `roles-${today}.csv`,
 *   sortModel: grid.sortModel,
 *   filterModel: grid.debouncedFilter,
 * })
 * ```
 */
export async function exportAllToCsv<T>(config: ExportAllConfig<T>) {
  const {
    endpoint,
    columns,
    filename,
    sortModel,
    filterModel,
    filterStrategy = "gridFilter",
  } = config

  const params = new URLSearchParams({
    page: "1",
    pageSize: "10000",
  })

  if (sortModel.length > 0) {
    params.set("sortBy", sortModel[0].colId)
    params.set("sortDir", sortModel[0].sort.toUpperCase())
  }

  if (Object.keys(filterModel).length > 0) {
    if (filterStrategy === "gridFilter") {
      params.set("gridFilter", JSON.stringify(filterModel))
    } else {
      const mapped = filterStrategy(filterModel)
      for (const [k, v] of Object.entries(mapped)) {
        params.set(k, v)
      }
    }
  }

  const res = await fetch(`${endpoint}?${params}`, { credentials: "include" })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = await res.json()
  downloadCsv(json.data, columns, filename)
}
