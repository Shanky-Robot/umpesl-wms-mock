import { ReactNode } from "react"

export type SortDirection = "asc" | "desc"

export interface SortConfig {
  column: string
  direction: SortDirection
}

export interface PaginationConfig {
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
}

export interface FilterOption {
  label: string
  value: string
  count?: number
}

export interface FilterConfig {
  id: string
  label: string
  type: "select" | "multi-select" | "date-range" | "number-range" | "boolean"
  options?: FilterOption[]
  placeholder?: string
}

export interface ActiveFilter {
  filterId: string
  value: unknown
}

export interface ColumnDef<T = Record<string, unknown>> {
  id: string
  header: string
  accessorKey?: keyof T
  accessorFn?: (row: T) => unknown
  cell?: (value: unknown, row: T) => ReactNode
  sortable?: boolean
  filterable?: boolean
  width?: string | number
  minWidth?: string | number
  align?: "left" | "center" | "right"
  hidden?: boolean
  sticky?: "left" | "right"
}

export interface TableState {
  search: string
  sort: SortConfig | null
  pagination: PaginationConfig
  filters: ActiveFilter[]
  selectedRows: string[]
}

export interface TableQueryParams {
  search?: string
  sortBy?: string
  sortDir?: SortDirection
  page?: number
  pageSize?: number
  filters?: Record<string, unknown>
}

export interface TableDataResponse<T> {
  data: T[]
  pagination: {
    page: number
    pageSize: number
    totalItems: number
    totalPages: number
  }
}
