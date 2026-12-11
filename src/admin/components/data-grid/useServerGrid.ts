import type { FilterModel } from "ag-grid-community"
import { useCallback, useEffect, useRef, useState } from "react"

// ── Types ────────────────────────────────────────────────────────────────────

export interface PaginationInfo {
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
}

export interface SortModel {
  colId: string
  sort: string
}

export interface ServerGridConfig {
  /** API endpoint to fetch data from (e.g. "/admin/roles") */
  endpoint: string
  /** Default page size (default: 10) */
  defaultPageSize?: number
  /** Default sort (e.g. [{ colId: "name", sort: "asc" }]) */
  defaultSort?: SortModel[]
  /**
   * How to send the AG Grid filter model to the API.
   *
   * - `"gridFilter"` (default) — sends the entire filter model as a JSON
   *   `gridFilter` query param. Use with APIs that call `parseGridQuery()`.
   *
   * - A custom function — receives the debounced AG Grid filter model and
   *   returns key-value pairs to append to the URLSearchParams.
   *   Use for APIs that expect `filter_*` / `search` params.
   */
  filterStrategy?:
    | "gridFilter"
    | ((filterModel: FilterModel) => Record<string, string>)
  /** Debounce delay for filter changes in ms (default: 300) */
  filterDebounce?: number
}

export interface ServerGridReturn<T> {
  /** Current page of data */
  data: T[]
  /** Pagination metadata */
  pagination: PaginationInfo
  /** Whether data is currently loading */
  loading: boolean
  /** Error message if the last fetch failed */
  error: string | null
  /** Current page number */
  page: number
  /** Current page size */
  pageSize: number
  /** Current sort model (pass to export) */
  sortModel: SortModel[]
  /** Current (un-debounced) filter model — use for toolbar display */
  filterModel: FilterModel
  /** Current debounced filter model (pass to export) */
  debouncedFilter: FilterModel
  /** Set the current page */
  setPage: (page: number) => void
  /** Callback for AG Grid onPageSizeChange — resets to page 1 */
  handlePageSizeChange: (size: number) => void
  /** Callback for AG Grid onSortChanged — resets to page 1 */
  handleSortChanged: (sortModel: SortModel[]) => void
  /** Callback for AG Grid onFilterChanged */
  setFilterModel: (filterModel: FilterModel) => void
  /** Clear all filters and reset to page 1 */
  clearFilters: () => void
  /** Re-fetch current page */
  refetch: () => void
  /** Whether any filters are active */
  hasActiveFilters: boolean
}

// ── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Generic hook for server-side AG Grid data fetching.
 *
 * Handles pagination, sorting, debounced filtering, loading/error states,
 * and API communication. Pages only need to provide column definitions
 * and cell renderers.
 *
 * @example
 * ```tsx
 * const grid = useServerGrid<Role>({
 *   endpoint: "/admin/roles",
 *   defaultPageSize: 25,
 *   defaultSort: [{ colId: "name", sort: "asc" }],
 * })
 *
 * <PaginatedDataGrid
 *   columns={columns}
 *   rowData={grid.data}
 *   totalRows={grid.pagination.totalItems}
 *   page={grid.page}
 *   pageSize={grid.pageSize}
 *   loading={grid.loading}
 *   onPageChange={grid.setPage}
 *   onPageSizeChange={grid.handlePageSizeChange}
 *   onSortChanged={grid.handleSortChanged}
 *   onFilterChanged={grid.setFilterModel}
 * />
 * ```
 */
export function useServerGrid<T>(config: ServerGridConfig): ServerGridReturn<T> {
  const {
    endpoint,
    defaultPageSize = 10,
    defaultSort = [],
    filterStrategy = "gridFilter",
    filterDebounce = 300,
  } = config

  const [data, setData] = useState<T[]>([])
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    pageSize: defaultPageSize,
    totalItems: 0,
    totalPages: 0,
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(defaultPageSize)
  const [sortModel, setSortModel] = useState<SortModel[]>(defaultSort)
  const [filterModel, setFilterModel] = useState<FilterModel>({})
  const [debouncedFilter, setDebouncedFilter] = useState<FilterModel>({})
  const filterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fetchCounter = useRef(0)

  // Debounce filter changes
  useEffect(() => {
    if (filterTimerRef.current) clearTimeout(filterTimerRef.current)
    filterTimerRef.current = setTimeout(() => {
      setDebouncedFilter(filterModel)
      setPage(1)
    }, filterDebounce)
    return () => {
      if (filterTimerRef.current) clearTimeout(filterTimerRef.current)
    }
  }, [filterModel, filterDebounce])

  // Build query params from current state
  const buildParams = useCallback(
    (overrides?: { page?: number; pageSize?: number; filters?: FilterModel }) => {
      const p = overrides?.page ?? page
      const ps = overrides?.pageSize ?? pageSize
      const filters = overrides?.filters ?? debouncedFilter

      const params = new URLSearchParams({
        page: String(p),
        pageSize: String(ps),
      })

      if (sortModel.length > 0) {
        params.set("sortBy", sortModel[0].colId)
        params.set("sortDir", sortModel[0].sort.toUpperCase())
      }

      if (Object.keys(filters).length > 0) {
        if (filterStrategy === "gridFilter") {
          params.set("gridFilter", JSON.stringify(filters))
        } else {
          const mapped = filterStrategy(filters)
          for (const [k, v] of Object.entries(mapped)) {
            params.set(k, v)
          }
        }
      }

      return params
    },
    [page, pageSize, sortModel, debouncedFilter, filterStrategy],
  )

  // Fetch data from API
  const fetchData = useCallback(() => {
    const params = buildParams()
    const currentFetch = ++fetchCounter.current

    setLoading(true)
    setError(null)
    fetch(`${endpoint}?${params}`, { credentials: "include" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((res) => {
        // Ignore stale responses
        if (currentFetch !== fetchCounter.current) return
        setData(res.data || [])
        const nextPagination: PaginationInfo =
          res.pagination || { page, pageSize, totalItems: 0, totalPages: 0 }
        setPagination(nextPagination)
        // The API is the source of truth for page size: it may clamp or ignore
        // the requested value. Without this the page-size Select would keep
        // showing the requested size while the grid rendered the server's, and
        // the "X-Y of Z" range would be computed from the wrong number.
        if (
          typeof nextPagination.pageSize === "number" &&
          nextPagination.pageSize > 0 &&
          nextPagination.pageSize !== pageSize
        ) {
          setPageSize(nextPagination.pageSize)
        }
      })
      .catch((err) => {
        if (currentFetch !== fetchCounter.current) return
        console.error(`Failed to fetch ${endpoint}:`, err)
        setError("Failed to load data. Please try again.")
        setData([])
      })
      .finally(() => {
        if (currentFetch === fetchCounter.current) setLoading(false)
      })
  }, [endpoint, buildParams, page, pageSize])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const handleSortChanged = useCallback((newSortModel: SortModel[]) => {
    setSortModel(newSortModel)
    setPage(1)
  }, [])

  const handlePageSizeChange = useCallback((newSize: number) => {
    if (!Number.isFinite(newSize) || newSize <= 0) return
    setPageSize(newSize)
    setPage(1)
  }, [])

  const clearFilters = useCallback(() => {
    setFilterModel({})
    setDebouncedFilter({})
    setPage(1)
  }, [])

  const hasActiveFilters = Object.keys(debouncedFilter).length > 0

  return {
    data,
    pagination,
    loading,
    error,
    page,
    pageSize,
    sortModel,
    filterModel,
    debouncedFilter,
    setPage,
    handlePageSizeChange,
    handleSortChanged,
    setFilterModel,
    clearFilters,
    refetch: fetchData,
    hasActiveFilters,
  }
}
