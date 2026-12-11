import {
  DataTable,
  useDataTable,
  type DataTablePaginationState,
  type DataTableSortingState,
} from "@medusajs/ui"
import { useMemo, useState, type ReactNode } from "react"

/** The column definitions `useDataTable` takes, for rows of type `T`. */
export type GridColumns<T> = Parameters<typeof useDataTable<T>>[0]["columns"]

/**
 * The WMS screens' table: the stock `DataTable`, which the UI fork renders
 * with AG Grid (`enhancedTable` flag) — sortable headers, column resizing,
 * search and pagination — over rows already loaded in the page.
 *
 * Search, sort and paging run here on the client (the WMS lists are one
 * area's records, capped server-side); the server has already confined the
 * rows to the viewer's ULB and areas.
 */
export function WmsGrid<T>({
  rows,
  columns,
  getRowId,
  loading = false,
  searchText,
  searchPlaceholder = "Search…",
  toolbarActions,
  pageSize = 20,
}: {
  rows: T[]
  columns: GridColumns<T>
  getRowId: (row: T) => string
  loading?: boolean
  /** The text a row is searched by; omit to hide the search box. */
  searchText?: (row: T) => string
  searchPlaceholder?: string
  /** Buttons shown in the toolbar (e.g. "New consumer"). */
  toolbarActions?: ReactNode
  pageSize?: number
}) {
  const [search, setSearch] = useState("")
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize,
  })

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    const found =
      term && searchText ? rows.filter((r) => searchText(r).toLowerCase().includes(term)) : [...rows]
    if (sorting) {
      const value = (row: T) =>
        String((row as unknown as Record<string, unknown>)[sorting.id] ?? "")
      found.sort((a, b) => {
        const cmp = value(a).localeCompare(value(b), undefined, { numeric: true })
        return sorting.desc ? -cmp : cmp
      })
    }
    return found
  }, [rows, search, searchText, sorting])

  const table = useDataTable({
    data: visible,
    columns,
    getRowId,
    rowCount: visible.length,
    isLoading: loading,
    manualPagination: false,
    ...(searchText ? { search: { state: search, onSearchChange: setSearch } } : {}),
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  return (
    <DataTable instance={table}>
      {(searchText || toolbarActions) && (
        <DataTable.Toolbar searchPlaceholder={searchPlaceholder} toolbarActions={toolbarActions} />
      )}
      <DataTable.Table />
      <DataTable.Pagination />
    </DataTable>
  )
}
