import type { MedusaRequest } from "@medusajs/framework/http"

export interface GridQueryParams {
  page: number
  pageSize: number
  skip: number
  take: number
  sortBy?: string
  sortDir: "ASC" | "DESC"
  filters: GridFilters
}

/**
 * One AG Grid column filter, as the client sends it (text, number or date
 * filter model, optionally two conditions joined by AND/OR).
 */
export interface AgGridColumnFilter {
  filterType?: string
  type?: string
  filter?: string | number | null
  filterTo?: number | null
  dateFrom?: string | null
  dateTo?: string | null
  operator?: "AND" | "OR"
  condition1?: AgGridColumnFilter
  condition2?: AgGridColumnFilter
}

/** AG Grid filter model: column id → column filter. */
export type AgGridFilterModel = Record<string, AgGridColumnFilter>

/** A scalar a translated filter compares against. */
export type GridScalar = string | number

/** An operator filter in MedusaService style (`$like`, `$gte`, …). */
export interface GridOperatorFilter {
  $like?: string
  $nlike?: string
  $ne?: GridScalar
  $lt?: GridScalar
  $lte?: GridScalar
  $gt?: GridScalar
  $gte?: GridScalar
  $dateNotEqual?: { start: string; end: string }
  $compound?: { operator: "AND" | "OR"; conditions: GridFieldFilter[] }
}

/** A translated filter for one field: an exact value or an operator filter. */
export type GridFieldFilter = GridScalar | GridOperatorFilter

/** Translated filters: field → filter. */
export type GridFilters = Record<string, GridFieldFilter>

/**
 * Allowed fields that can be filtered/sorted on.
 * Prevents arbitrary column injection.
 */
const ALLOWED_FIELDS = new Set([
  "po_number",
  "vendor_name", // virtual — handled separately
  "status",
  "priority",
  "department",
  "order_date",
  "expected_delivery_date",
  "total_amount",
  "line_item_count", // virtual — handled separately
  "created_by",
])

/**
 * Parse AG Grid query parameters from the request.
 */
export function parseGridQuery(req: MedusaRequest): GridQueryParams {
  const page = Math.max(1, parseInt(req.query.page as string) || 1)
  const pageSize = Math.min(10000, Math.max(1, parseInt(req.query.pageSize as string) || 10))
  const skip = (page - 1) * pageSize
  const take = pageSize

  const sortBy = req.query.sortBy as string | undefined
  const sortDir = (
    (req.query.sortDir as string)?.toUpperCase() === "DESC" ? "DESC" : "ASC"
  ) as "ASC" | "DESC"

  // Parse AG Grid filter model from JSON query param
  let gridFilter: AgGridFilterModel = {}
  if (req.query.gridFilter) {
    try {
      const parsed: unknown = JSON.parse(req.query.gridFilter as string)
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        gridFilter = parsed as AgGridFilterModel
      }
    } catch {
      // Invalid JSON — ignore filters
    }
  }

  const filters = translateGridFilters(gridFilter)

  return { page, pageSize, skip, take, sortBy, sortDir, filters }
}

/**
 * Translate AG Grid filter model to MedusaService filter format.
 *
 * AG Grid filter model example:
 *   { vendor_name: { filterType: "text", type: "contains", filter: "Bharat" } }
 *
 * MedusaService filter format:
 *   { vendor_name: { $like: "%Bharat%" } }
 */
export function translateGridFilters(gridFilter: AgGridFilterModel): GridFilters {
  const filters: GridFilters = {}

  for (const [field, model] of Object.entries(gridFilter)) {
    if (!model || !ALLOWED_FIELDS.has(field)) continue

    const translated = translateSingleFilter(model)
    if (translated !== undefined) {
      filters[field] = translated
    }
  }

  return filters
}

function translateSingleFilter(
  model: AgGridColumnFilter | undefined,
): GridFieldFilter | undefined {
  if (!model || !model.filterType) return undefined

  // Handle compound filters (two conditions on the same column)
  // AG Grid sends: { filterType, operator: "AND"|"OR", condition1: {...}, condition2: {...} }
  if (model.operator && model.condition1) {
    const cond1 = translateSingleFilter(model.condition1)
    const cond2 = translateSingleFilter(model.condition2)
    if (cond1 === undefined) return cond2
    if (cond2 === undefined) return cond1
    return {
      $compound: {
        operator: model.operator, // "AND" or "OR"
        conditions: [cond1, cond2],
      },
    }
  }

  switch (model.filterType) {
    case "text":
      return translateTextFilter(model)
    case "number":
      return translateNumberFilter(model)
    case "date":
      return translateDateFilter(model)
    default:
      return undefined
  }
}

function translateTextFilter(model: AgGridColumnFilter): GridFieldFilter | undefined {
  const value = model.filter
  if (!value) return undefined

  switch (model.type) {
    case "contains":
      return { $like: `%${value}%` }
    case "notContains":
      return { $nlike: `%${value}%` }
    case "equals":
      return value
    case "notEqual":
      return { $ne: value }
    case "startsWith":
      return { $like: `${value}%` }
    case "endsWith":
      return { $like: `%${value}` }
    default:
      return { $like: `%${value}%` }
  }
}

function translateNumberFilter(model: AgGridColumnFilter): GridFieldFilter | undefined {
  const value = model.filter
  if (value == null) return undefined

  switch (model.type) {
    case "equals":
      return value
    case "notEqual":
      return { $ne: value }
    case "lessThan":
      return { $lt: value }
    case "greaterThan":
      return { $gt: value }
    case "lessThanOrEqual":
      return { $lte: value }
    case "greaterThanOrEqual":
      return { $gte: value }
    case "inRange":
      return { $gte: value, $lte: model.filterTo ?? undefined }
    default:
      return undefined
  }
}

/**
 * Extract the date portion (YYYY-MM-DD) from an AG Grid date string
 * and return UTC start-of-day. AG Grid sends "2025-06-15 00:00:00" which
 * `new Date()` parses as local time — we must extract the date part directly.
 */
function toUTCStartOfDay(d: Date | string): string {
  // Extract YYYY-MM-DD from the string to avoid local-time parsing issues
  const s = typeof d === "string" ? d : d.toISOString()
  const match = s.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return new Date(s).toISOString()
  return `${match[1]}-${match[2]}-${match[3]}T00:00:00.000Z`
}

function toUTCEndOfDay(d: Date | string): string {
  const s = typeof d === "string" ? d : d.toISOString()
  const match = s.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return new Date(s).toISOString()
  return `${match[1]}-${match[2]}-${match[3]}T23:59:59.999Z`
}

function translateDateFilter(model: AgGridColumnFilter): GridFieldFilter | undefined {
  const dateFrom = model.dateFrom ?? null
  const dateTo = model.dateTo ?? null

  switch (model.type) {
    case "equals":
      if (!dateFrom) return undefined
      return { $gte: toUTCStartOfDay(dateFrom), $lte: toUTCEndOfDay(dateFrom) }
    case "notEqual":
      if (!dateFrom) return undefined
      return { $dateNotEqual: { start: toUTCStartOfDay(dateFrom), end: toUTCEndOfDay(dateFrom) } }
    case "lessThan":
      if (!dateFrom) return undefined
      return { $lt: toUTCStartOfDay(dateFrom) }
    case "greaterThan":
      if (!dateFrom) return undefined
      return { $gt: toUTCEndOfDay(dateFrom) }
    case "inRange":
      if (!dateFrom || !dateTo) return undefined
      return { $gte: toUTCStartOfDay(dateFrom), $lte: toUTCEndOfDay(dateTo) }
    default:
      return undefined
  }
}
