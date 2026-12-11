import { useState, useCallback, useMemo, useEffect } from "react"
import { useSearchParams } from "react-router-dom"
import type {
  TableState,
  SortConfig,
  ActiveFilter,
  PaginationConfig,
  TableQueryParams,
} from "../types/table.types"

interface UseTableOptions {
  defaultPageSize?: number
  defaultSort?: SortConfig
  persistToUrl?: boolean
  onStateChange?: (params: TableQueryParams) => void
}

// Helper to parse filters from URL
function parseFiltersFromUrl(params: URLSearchParams): ActiveFilter[] {
  const filters: ActiveFilter[] = []

  params.forEach((value, key) => {
    if (key.startsWith("filter_")) {
      const filterId = key.replace("filter_", "")
      filters.push({
        filterId,
        value: value.includes(",") ? value.split(",") : value,
      })
    }
  })

  return filters
}

export function useTable(options: UseTableOptions = {}) {
  const {
    defaultPageSize = 10,
    defaultSort = null,
    persistToUrl = true,
    onStateChange,
  } = options

  const [searchParams, setSearchParams] = useSearchParams()

  // ============================================
  // Initialize state from URL or defaults
  // ============================================
  const getInitialState = (): TableState => {
    if (persistToUrl) {
      return {
        search: searchParams.get("search") || "",
        sort: searchParams.get("sortBy")
          ? {
              column: searchParams.get("sortBy")!,
              direction:
                (searchParams.get("sortDir") as "asc" | "desc") || "asc",
            }
          : defaultSort,
        pagination: {
          page: parseInt(searchParams.get("page") || "1"),
          pageSize: parseInt(
            searchParams.get("pageSize") || String(defaultPageSize),
          ),
          totalItems: 0,
          totalPages: 0,
        },
        filters: parseFiltersFromUrl(searchParams),
        selectedRows: [],
      }
    }

    return {
      search: "",
      sort: defaultSort,
      pagination: {
        page: 1,
        pageSize: defaultPageSize,
        totalItems: 0,
        totalPages: 0,
      },
      filters: [],
      selectedRows: [],
    }
  }

  const [state, setState] = useState<TableState>(getInitialState)

  // ============================================
  // Sync state to URL
  // ============================================
  useEffect(() => {
    if (!persistToUrl) return

    const params = new URLSearchParams()

    if (state.search) params.set("search", state.search)
    if (state.sort) {
      params.set("sortBy", state.sort.column)
      params.set("sortDir", state.sort.direction)
    }
    if (state.pagination.page > 1)
      params.set("page", String(state.pagination.page))
    if (state.pagination.pageSize !== defaultPageSize) {
      params.set("pageSize", String(state.pagination.pageSize))
    }

    state.filters.forEach((filter) => {
      if (Array.isArray(filter.value)) {
        params.set(`filter_${filter.filterId}`, filter.value.join(","))
      } else if (filter.value !== undefined && filter.value !== "") {
        params.set(`filter_${filter.filterId}`, String(filter.value))
      }
    })

    setSearchParams(params, { replace: true })
  }, [state.search, state.sort, state.pagination.page, state.pagination.pageSize, state.filters, persistToUrl, defaultPageSize, setSearchParams])

  // ============================================
  // Actions
  // ============================================
  const setSearch = useCallback((search: string) => {
    setState((prev) => ({
      ...prev,
      search,
      pagination: { ...prev.pagination, page: 1 },
    }))
  }, [])

  const setSort = useCallback((column: string) => {
    setState((prev) => {
      const newDirection =
        prev.sort?.column === column && prev.sort.direction === "asc"
          ? "desc"
          : "asc"

      return {
        ...prev,
        sort: { column, direction: newDirection },
        pagination: { ...prev.pagination, page: 1 },
      }
    })
  }, [])

  const setPage = useCallback((page: number) => {
    setState((prev) => ({
      ...prev,
      pagination: { ...prev.pagination, page },
    }))
  }, [])

  const setPageSize = useCallback((pageSize: number) => {
    setState((prev) => ({
      ...prev,
      pagination: { ...prev.pagination, pageSize, page: 1 },
    }))
  }, [])

  const setFilter = useCallback((filterId: string, value: unknown) => {
    setState((prev) => {
      const existingIndex = prev.filters.findIndex(
        (f) => f.filterId === filterId,
      )
      let newFilters: ActiveFilter[]

      if (
        value === undefined ||
        value === "" ||
        (Array.isArray(value) && value.length === 0)
      ) {
        // Remove filter
        newFilters = prev.filters.filter((f) => f.filterId !== filterId)
      } else if (existingIndex >= 0) {
        // Update existing filter
        newFilters = [...prev.filters]
        newFilters[existingIndex] = { filterId, value }
      } else {
        // Add new filter
        newFilters = [...prev.filters, { filterId, value }]
      }

      return {
        ...prev,
        filters: newFilters,
        pagination: { ...prev.pagination, page: 1 },
      }
    })
  }, [])

  const clearFilters = useCallback(() => {
    setState((prev) => ({
      ...prev,
      filters: [],
      pagination: { ...prev.pagination, page: 1 },
    }))
  }, [])

  const setSelectedRows = useCallback((rows: string[]) => {
    setState((prev) => ({ ...prev, selectedRows: rows }))
  }, [])

  const toggleRowSelection = useCallback((rowId: string) => {
    setState((prev) => {
      const isSelected = prev.selectedRows.includes(rowId)
      return {
        ...prev,
        selectedRows: isSelected
          ? prev.selectedRows.filter((id) => id !== rowId)
          : [...prev.selectedRows, rowId],
      }
    })
  }, [])

  const toggleAllRows = useCallback((rowIds: string[]) => {
    setState((prev) => {
      const allSelected = rowIds.every((id) => prev.selectedRows.includes(id))
      return {
        ...prev,
        selectedRows: allSelected ? [] : rowIds,
      }
    })
  }, [])

  const updatePagination = useCallback(
    (pagination: Partial<PaginationConfig>) => {
      setState((prev) => ({
        ...prev,
        pagination: { ...prev.pagination, ...pagination },
      }))
    },
    [],
  )

  const resetTable = useCallback(() => {
    setState(getInitialState())
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ============================================
  // Query params for API
  // ============================================
  const queryParams = useMemo((): TableQueryParams => {
    const params: TableQueryParams = {
      page: state.pagination.page,
      pageSize: state.pagination.pageSize,
    }

    if (state.search) params.search = state.search
    if (state.sort) {
      params.sortBy = state.sort.column
      params.sortDir = state.sort.direction
    }

    if (state.filters.length > 0) {
      params.filters = state.filters.reduce(
        (acc, filter) => {
          acc[filter.filterId] = filter.value
          return acc
        },
        {} as Record<string, unknown>,
      )
    }

    return params
  }, [state.pagination.page, state.pagination.pageSize, state.search, state.sort, state.filters])

  // Notify parent of state changes
  useEffect(() => {
    onStateChange?.(queryParams)
  }, [queryParams, onStateChange])

  return {
    // State
    state,
    search: state.search,
    sort: state.sort,
    pagination: state.pagination,
    filters: state.filters,
    selectedRows: state.selectedRows,
    queryParams,

    // Actions
    setSearch,
    setSort,
    setPage,
    setPageSize,
    setFilter,
    clearFilters,
    setSelectedRows,
    toggleRowSelection,
    toggleAllRows,
    updatePagination,
    resetTable,
  }
}
