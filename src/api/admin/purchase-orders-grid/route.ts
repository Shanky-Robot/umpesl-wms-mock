import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { parseGridQuery, type GridFieldFilter } from "../shared/grid-query"
import { buildPaginationResponse } from "../shared/pagination"

// ── Types ──────────────────────────────────────────────────────────────────

interface PurchaseOrderRow {
  id: string
  po_number: string
  vendor_name: string
  status: string
  priority: string
  department: string
  order_date: string
  expected_delivery_date: string
  line_item_count: number
  total_amount: number
  currency: string
  created_by: string
}

// ── Constants ──────────────────────────────────────────────────────────────

const STATUSES = [
  "draft", "submitted", "approved", "in_progress",
  "partially_delivered", "delivered", "closed", "cancelled",
]
const STATUS_WEIGHTS = [15, 10, 25, 20, 10, 10, 5, 5]

const DEPARTMENTS = [
  "Naval Stores", "Engineering", "Electrical",
  "Weapons", "Hull", "Logistics", "Quality Assurance",
]

const PRIORITIES = ["low", "medium", "high", "critical"]
const PRIORITY_WEIGHTS = [15, 40, 30, 15]

const USERS = [
  "Cmdr. R. Sharma", "Lt. Cmdr. P. Singh", "Capt. A. Mehta",
  "Lt. V. Reddy", "Cmdr. S. Nair",
]

const VENDOR_NAMES = [
  "Bharat Electronics Ltd", "Hindustan Aeronautics Ltd",
  "Larsen & Toubro Defence", "Mazagon Dock Shipbuilders",
  "Garden Reach Shipbuilders", "Goa Shipyard Ltd",
  "Cochin Shipyard Ltd", "BEL Optronic Devices",
  "GRSE Naval Systems", "Tata Advanced Systems",
]

const TOTAL_ROWS = 200

// ── Deterministic data generation ──────────────────────────────────────────

let cachedRows: PurchaseOrderRow[] | null = null

async function generateRows(): Promise<PurchaseOrderRow[]> {
  if (cachedRows) return cachedRows

  const { faker } = await import("@faker-js/faker")
  faker.seed(42)

  function weightedPick<T>(items: T[], weights: number[]): T {
    const total = weights.reduce((a, b) => a + b, 0)
    let r = faker.number.float({ min: 0, max: total })
    for (let i = 0; i < items.length; i++) {
      r -= weights[i]
      if (r <= 0) return items[i]
    }
    return items[items.length - 1]
  }

  const rows: PurchaseOrderRow[] = []
  for (let i = 0; i < TOTAL_ROWS; i++) {
    const orderDate = faker.date.between({
      from: "2025-01-01",
      to: "2025-12-31",
    })
    const expectedDelivery = faker.date.between({
      from: orderDate,
      to: new Date(orderDate.getTime() + 90 * 24 * 60 * 60 * 1000),
    })

    rows.push({
      id: faker.string.uuid(),
      po_number: `PO-${String(i + 1).padStart(4, "0")}`,
      vendor_name: faker.helpers.arrayElement(VENDOR_NAMES),
      status: weightedPick(STATUSES, STATUS_WEIGHTS),
      priority: weightedPick(PRIORITIES, PRIORITY_WEIGHTS),
      department: faker.helpers.arrayElement(DEPARTMENTS),
      order_date: orderDate.toISOString(),
      expected_delivery_date: expectedDelivery.toISOString(),
      line_item_count: faker.number.int({ min: 1, max: 5 }),
      total_amount: faker.number.int({ min: 5000, max: 5000000 }),
      currency: "INR",
      created_by: faker.helpers.arrayElement(USERS),
    })
  }

  cachedRows = rows
  return rows
}

// ── Filtering ──────────────────────────────────────────────────────────────

function matchesFilter(
  row: PurchaseOrderRow,
  field: string,
  filter: GridFieldFilter,
): boolean {
  // Handle compound filters (two conditions on the same column)
  if (typeof filter === "object" && filter.$compound) {
    const { operator, conditions } = filter.$compound
    if (operator === "OR") {
      return conditions.some((cond) => matchesFilter(row, field, cond))
    }
    // Default to AND
    return conditions.every((cond) => matchesFilter(row, field, cond))
  }

  const value = row[field as keyof PurchaseOrderRow]
  if (value == null) return false

  if (typeof filter === "string" || typeof filter === "number") {
    // Normalize underscores/spaces for string comparison (e.g. "Partially Delivered" matches "partially_delivered")
    const valStr = String(value).replace(/[_ ]/g, " ").toLowerCase()
    const filterStr = String(filter).replace(/[_ ]/g, " ").toLowerCase()
    return valStr === filterStr
  }

  // From here on `filter` is an operator filter (scalars returned above).
  // Normalize: treat underscores and spaces as equivalent for matching
  const normalize = (s: string) => s.replace(/[_ ]/g, "[_ ]")

  if (filter?.$like) {
    const pattern = String(filter.$like)
      .replace(/%/g, ".*")
      .replace(/_/g, ".") // SQL single-char wildcard
    // Also try matching with underscores/spaces treated as equivalent
    const normalized = normalize(pattern)
    return new RegExp(normalized, "i").test(String(value))
  }

  if (filter?.$nlike) {
    const pattern = String(filter.$nlike)
      .replace(/%/g, ".*")
      .replace(/_/g, ".")
    const normalized = normalize(pattern)
    return !new RegExp(normalized, "i").test(String(value))
  }

  if (filter?.$ne !== undefined) {
    const valStr = String(value).replace(/[_ ]/g, " ")
    const filterStr = String(filter.$ne).replace(/[_ ]/g, " ")
    return valStr.toLowerCase() !== filterStr.toLowerCase()
  }

  // Date "notEqual" — exclude rows whose date falls within that day
  if (filter?.$dateNotEqual) {
    const ts = new Date(String(value)).getTime()
    const start = new Date(filter.$dateNotEqual.start).getTime()
    const end = new Date(filter.$dateNotEqual.end).getTime()
    return ts < start || ts > end
  }

  // For date fields, compare as timestamps; for numbers, compare numerically
  const toNum = (v: unknown): number =>
    typeof v === "number" ? v : new Date(String(v)).getTime()

  const numVal = toNum(value)

  if (filter?.$gt !== undefined) return numVal > toNum(filter.$gt)
  if (filter?.$gte !== undefined && filter?.$lt !== undefined) {
    return numVal >= toNum(filter.$gte) && numVal < toNum(filter.$lt)
  }
  if (filter?.$gte !== undefined && filter?.$lte !== undefined) {
    return numVal >= toNum(filter.$gte) && numVal <= toNum(filter.$lte)
  }
  if (filter?.$gte !== undefined) return numVal >= toNum(filter.$gte)
  if (filter?.$lte !== undefined) return numVal <= toNum(filter.$lte)
  if (filter?.$lt !== undefined) return numVal < toNum(filter.$lt)

  return true
}

// ── Route ──────────────────────────────────────────────────────────────────

/**
 * @route GET /admin/purchase-orders-grid
 * @description List purchase orders for AG Grid using faker-generated data
 *              with server-side pagination, sorting, and filtering.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = parseGridQuery(req)
  const allRows = await generateRows()

  // Apply filters
  let filtered = allRows
  for (const [field, filter] of Object.entries(query.filters)) {
    filtered = filtered.filter((row) => matchesFilter(row, field, filter))
  }

  // Apply sorting
  if (query.sortBy) {
    const dir = query.sortDir === "DESC" ? -1 : 1
    filtered = [...filtered].sort((a, b) => {
      const aVal = a[query.sortBy as keyof PurchaseOrderRow]
      const bVal = b[query.sortBy as keyof PurchaseOrderRow]
      if (typeof aVal === "number" && typeof bVal === "number") {
        return (aVal - bVal) * dir
      }
      return String(aVal ?? "").localeCompare(String(bVal ?? "")) * dir
    })
  }

  // Paginate
  const total = filtered.length
  const page = filtered.slice(query.skip, query.skip + query.take)

  res.json(buildPaginationResponse(page, total, {
    page: query.page,
    pageSize: query.pageSize,
    skip: query.skip,
    take: query.take,
  }))
}
