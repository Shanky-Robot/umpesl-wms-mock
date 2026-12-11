import type { MedusaRequest } from "@medusajs/framework/http"

export interface PaginationParams {
  page: number
  pageSize: number
  skip: number
  take: number
}

export interface SortParams {
  sortBy: string
  sortDir: "ASC" | "DESC"
}

/** A `filter_<field>` query value: comma lists become arrays, "true"/"false" booleans. */
export type TableFilterValue = string | string[] | boolean

export interface QueryParams extends PaginationParams, Partial<SortParams> {
  search?: string
  filters: Record<string, TableFilterValue>
}

export function parseTableQuery(req: MedusaRequest): QueryParams {
  const page = Math.max(1, parseInt(req.query.page as string) || 1)
  const pageSize = Math.min(
    10000,
    Math.max(1, parseInt(req.query.pageSize as string) || 10),
  )
  const skip = (page - 1) * pageSize
  const take = pageSize

  const sortBy = req.query.sortBy as string
  const sortDir = (
    (req.query.sortDir as string)?.toUpperCase() === "DESC" ? "DESC" : "ASC"
  ) as "ASC" | "DESC"

  const search = req.query.search as string

  // Parse filters (filter_xxx query params)
  const filters: Record<string, TableFilterValue> = {}
  Object.keys(req.query).forEach((key) => {
    if (key.startsWith("filter_")) {
      const filterKey = key.replace("filter_", "")
      const value = req.query[key] as string

      // Handle comma-separated values as arrays
      if (value.includes(",")) {
        filters[filterKey] = value.split(",")
      } else if (value === "true") {
        filters[filterKey] = true
      } else if (value === "false") {
        filters[filterKey] = false
      } else {
        filters[filterKey] = value
      }
    }
  })

  return {
    page,
    pageSize,
    skip,
    take,
    sortBy,
    sortDir,
    search,
    filters,
  }
}

export function buildPaginationResponse<T>(
  data: T[],
  total: number,
  params: PaginationParams,
) {
  return {
    data,
    pagination: {
      page: params.page,
      pageSize: params.pageSize,
      totalItems: total,
      totalPages: Math.ceil(total / params.pageSize),
    },
  }
}
