import type { FilterModel } from "ag-grid-community"
import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Button,
  Container,
  Heading,
  Text,
  Badge,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import type {
  FilterDefinition,
  GroupByDefinition,
} from "../../types/data-grid.types"
import { DocumentText } from "@medusajs/icons"
import { useEffect, useMemo, useState } from "react"

import { useServerGrid } from "../../components/data-grid"
import type { CsvColumnDef } from "../../components/data-grid"

// ── Types ────────────────────────────────────────────────────────────────────

interface PurchaseOrderRow {
  id: string
  po_number: string
  vendor_name: string
  status: string
  order_date: string
  expected_delivery_date: string
  total_amount: number
  currency: string
  line_item_count: number
  department: string
  priority: string
  created_by: string
}

// ── Badge Color Maps ─────────────────────────────────────────────────────────

const STATUS_COLORS: Record<
  string,
  "grey" | "blue" | "green" | "orange" | "purple" | "red"
> = {
  draft: "grey",
  submitted: "blue",
  approved: "green",
  in_progress: "orange",
  partially_delivered: "orange",
  delivered: "green",
  closed: "purple",
  cancelled: "red",
}

const PRIORITY_COLORS: Record<
  string,
  "grey" | "blue" | "orange" | "red"
> = {
  low: "grey",
  medium: "blue",
  high: "orange",
  critical: "red",
}

// ── Formatters ───────────────────────────────────────────────────────────────

const formatCurrency = (value: number | null | undefined): string => {
  if (value == null) return "—"
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value)
}

const formatDate = (value: string | null | undefined): string => {
  if (!value) return "—"
  const d = new Date(value)
  if (isNaN(d.getTime())) return String(value)
  return d.toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  })
}

const prettyLabel = (v: string | null | undefined): string => {
  if (!v) return "—"
  return v.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

// ── Filter Definitions ──────────────────────────────────────────────────────

const FILTER_DEFINITIONS: FilterDefinition[] = [
  { field: "po_number", label: "PO Number", type: "text", placeholder: "Filter by PO number..." },
  {
    field: "vendor_name",
    label: "Vendor",
    type: "select",
    options: [
      { label: "Bharat Electronics Ltd", value: "Bharat Electronics Ltd" },
      { label: "Hindustan Aeronautics Ltd", value: "Hindustan Aeronautics Ltd" },
      { label: "Larsen & Toubro Defence", value: "Larsen & Toubro Defence" },
      { label: "Mazagon Dock Shipbuilders", value: "Mazagon Dock Shipbuilders" },
      { label: "Garden Reach Shipbuilders", value: "Garden Reach Shipbuilders" },
      { label: "Goa Shipyard Ltd", value: "Goa Shipyard Ltd" },
      { label: "Cochin Shipyard Ltd", value: "Cochin Shipyard Ltd" },
      { label: "BEL Optronic Devices", value: "BEL Optronic Devices" },
      { label: "GRSE Naval Systems", value: "GRSE Naval Systems" },
      { label: "Tata Advanced Systems", value: "Tata Advanced Systems" },
    ],
  },
  {
    field: "status",
    label: "Status",
    type: "select",
    options: [
      { label: "Draft", value: "draft" },
      { label: "Submitted", value: "submitted" },
      { label: "Approved", value: "approved" },
      { label: "In Progress", value: "in_progress" },
      { label: "Partially Delivered", value: "partially_delivered" },
      { label: "Delivered", value: "delivered" },
      { label: "Closed", value: "closed" },
      { label: "Cancelled", value: "cancelled" },
    ],
  },
  {
    field: "priority",
    label: "Priority",
    type: "select",
    options: [
      { label: "Low", value: "low" },
      { label: "Medium", value: "medium" },
      { label: "High", value: "high" },
      { label: "Critical", value: "critical" },
    ],
  },
  {
    field: "department",
    label: "Department",
    type: "select",
    options: [
      { label: "Naval Stores", value: "Naval Stores" },
      { label: "Engineering", value: "Engineering" },
      { label: "Electrical", value: "Electrical" },
      { label: "Weapons", value: "Weapons" },
      { label: "Hull", value: "Hull" },
      { label: "Logistics", value: "Logistics" },
      { label: "Quality Assurance", value: "Quality Assurance" },
    ],
  },
  { field: "order_date", label: "Order Date", type: "date" },
  { field: "total_amount", label: "Total Amount", type: "number" },
]

// ── Column Definitions ──────────────────────────────────────────────────────

const columnHelper = createDataTableColumnHelper<PurchaseOrderRow>()

const columns = [
  columnHelper.accessor("po_number", {
    header: "PO Number",
    enableSorting: true,
    sortLabel: "PO Number",
    cell: ({ getValue }) => (
      <Text className="font-semibold">{getValue()}</Text>
    ),
  }),
  columnHelper.accessor("vendor_name", {
    header: "Vendor",
    enableSorting: true,
    sortLabel: "Vendor",
  }),
  columnHelper.accessor("status", {
    header: "Status",
    enableSorting: true,
    sortLabel: "Status",
    cell: ({ getValue }) => {
      const v = getValue()
      return (
        <Badge color={STATUS_COLORS[v] || "grey"} size="small">
          {prettyLabel(v)}
        </Badge>
      )
    },
  }),
  columnHelper.accessor("priority", {
    header: "Priority",
    enableSorting: true,
    sortLabel: "Priority",
    cell: ({ getValue }) => {
      const v = getValue()
      return (
        <Badge color={PRIORITY_COLORS[v] || "grey"} size="small">
          {prettyLabel(v)}
        </Badge>
      )
    },
  }),
  columnHelper.accessor("department", {
    header: "Department",
    enableSorting: true,
    sortLabel: "Department",
  }),
  columnHelper.accessor("order_date", {
    header: "Order Date",
    enableSorting: true,
    sortLabel: "Order Date",
    cell: ({ getValue }) => <>{formatDate(getValue())}</>,
  }),
  columnHelper.accessor("expected_delivery_date", {
    header: "Expected Delivery",
    enableSorting: true,
    sortLabel: "Expected Delivery",
    cell: ({ getValue }) => <>{formatDate(getValue())}</>,
  }),
  columnHelper.accessor("line_item_count", {
    header: "Line Items",
    enableSorting: true,
    sortLabel: "Line Items",
    sortAscLabel: "Low-High",
    sortDescLabel: "High-Low",
    cell: ({ getValue }) => (
      <Text className="text-right">{getValue() ?? 0}</Text>
    ),
  }),
  columnHelper.accessor("total_amount", {
    header: "Total Amount",
    enableSorting: true,
    sortLabel: "Total Amount",
    sortAscLabel: "Low-High",
    sortDescLabel: "High-Low",
    cell: ({ getValue }) => (
      <Text className="text-right">{formatCurrency(getValue())}</Text>
    ),
  }),
  columnHelper.accessor("created_by", {
    header: "Created By",
    enableSorting: true,
    sortLabel: "Created By",
  }),
]

// ── CSV Column Definitions ──────────────────────────────────────────────────

const CSV_COLUMNS: CsvColumnDef<PurchaseOrderRow>[] = [
  { header: "PO Number", field: "po_number" },
  { header: "Vendor", field: "vendor_name" },
  { header: "Status", field: "status" },
  { header: "Priority", field: "priority" },
  { header: "Department", field: "department" },
  { header: "Order Date", field: "order_date" },
  { header: "Expected Delivery", field: "expected_delivery_date" },
  { header: "Line Items", field: "line_item_count" },
  { header: "Total Amount", field: "total_amount" },
  { header: "Created By", field: "created_by" },
]

// ── Helpers: convert DataTable state → AG-Grid-style models ─────────────────

/**
 * Convert DataTable filtering state + search into an AG Grid filter model so we
 * can reuse the existing `/admin/purchase-orders-grid` backend (which expects
 * AG Grid's gridFilter query param format via useServerGrid's default strategy).
 */
 
function buildAgFilterModel(
  filtering: DataTableFilteringState,
  search: string,
  searchField: string
): FilterModel {
  const model: FilterModel = {}

  // Fold the free-text search into the designated field as a "contains" filter
  if (search && search.trim()) {
    model[searchField] = {
      filterType: "text",
      type: "contains",
      filter: search.trim(),
    }
  }

  for (const [field, value] of Object.entries(filtering)) {
    if (value == null || value === "") continue

    if (typeof value === "string") {
      model[field] = {
        filterType: "text",
        type: "contains",
        filter: value,
      }
      continue
    }
    if (Array.isArray(value)) {
      // Multi-select: fall back to contains-any via OR-like comma join
      // Backend does not natively support this; use first value for now.
      if (value.length > 0) {
        model[field] = {
          filterType: "text",
          type: "equals",
          filter: String(value[0]),
        }
      }
      continue
    }
    if (typeof value === "object") {
      const v = value as Record<string, unknown>
      if ("$eq" in v) {
        model[field] = {
          filterType: "text",
          type: "equals",
          filter: String(v.$eq),
        }
      } else if ("$gt" in v) {
        model[field] = {
          filterType: "number",
          type: "greaterThan",
          filter: Number(v.$gt),
        }
      } else if ("$lt" in v) {
        model[field] = {
          filterType: "number",
          type: "lessThan",
          filter: Number(v.$lt),
        }
      } else if ("$gte" in v) {
        model[field] = {
          filterType: "number",
          type: "greaterThanOrEqual",
          filter: Number(v.$gte),
        }
      } else if ("$lte" in v) {
        model[field] = {
          filterType: "number",
          type: "lessThanOrEqual",
          filter: Number(v.$lte),
        }
      } else if ("$from" in v || "$to" in v) {
        model[field] = {
          filterType: "date",
          type: "inRange",
          dateFrom: v.$from ?? null,
          dateTo: v.$to ?? null,
        }
      }
    }
  }

  return model
}

// ── Page Component ──────────────────────────────────────────────────────────

// Group-by options offered through the stock `DataTable.Toolbar`. Stock
// `@medusajs/ui` ignores the `groupByDefinitions` prop; the fork's enhanced
// toolbar renders a Group By dropdown and surfaces these choices. Removing
// the fork makes the dropdown disappear with zero app-code changes.
const GROUP_BY_DEFINITIONS: GroupByDefinition[] = [
  { field: "status", label: "Status" },
  { field: "priority", label: "Priority" },
  { field: "department", label: "Department" },
  { field: "vendor_name", label: "Vendor" },
]

const PurchaseOrdersAgGridPage = () => {
  const grid = useServerGrid<PurchaseOrderRow>({
    endpoint: "/admin/purchase-orders-grid",
  })

  // DataTable state (source of truth for the UI)
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: grid.pageSize || 25,
  })

  // ── Bridge DataTable state → useServerGrid ──────────────────────────────

  // Pagination → server grid.
  //
  // `DataTable.Pagination`'s own `onPageSizeChange` handler is deliberately NOT
  // used to push the size into the grid: that would make both the handler and
  // this effect writers of the same state on one tick, which is what caused
  // page-size changes to intermittently not reach the server. This effect is
  // the single writer — the handler only updates DataTable state.
  useEffect(() => {
    const { pageIndex, pageSize } = pagination
    if (pageSize !== grid.pageSize) {
      // Resets to page 1 internally, so no setPage call is needed here.
      grid.handlePageSizeChange(pageSize)
      return
    }
    // useServerGrid uses 1-based pages
    grid.setPage(pageIndex + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.pageIndex, pagination.pageSize, grid.pageSize])

  // Sorting → server grid
  useEffect(() => {
    if (sorting) {
      grid.handleSortChanged([
        { colId: sorting.id, sort: sorting.desc ? "desc" : "asc" },
      ])
    } else {
      grid.handleSortChanged([])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorting])

  // Filtering + search → server grid (debounced naturally by useServerGrid)
  useEffect(() => {
    const agModel = buildAgFilterModel(filtering, search, "po_number")
    grid.setFilterModel(agModel)
    // Any filter/search change should reset to page 1
    setPagination((prev) =>
      prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtering, search])

  // Keep DataTable pagination in sync with the server grid. The API is the
  // source of truth for both values: it resets the page on a filter change and
  // may clamp the requested page size, and without this the table would keep
  // rendering the old size while the row data underneath had a different one.
  useEffect(() => {
    const serverPageIndex = Math.max(0, (grid.page ?? 1) - 1)
    setPagination((prev) =>
      prev.pageIndex === serverPageIndex && prev.pageSize === grid.pageSize
        ? prev
        : { ...prev, pageIndex: serverPageIndex, pageSize: grid.pageSize }
    )
  }, [grid.page, grid.pageSize])

  // ── Built-in CSV export config (consumed by DataTable.Toolbar) ──────────
  //
  // The fork's enhanced `DataTable.Toolbar` renders a built-in "Export CSV"
  // button when this prop is provided. Stock `@medusajs/ui` silently ignores
  // it — if the fork is removed, the button simply disappears and the page
  // still renders correctly. Set `disableCsvExport` on the toolbar to hide
  // the button even when this config is present (e.g. for read-only roles).
  const csvExportConfig = useMemo(
    () => ({
      endpoint: "/admin/purchase-orders-grid",
      columns: CSV_COLUMNS,
      filename: `purchase-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      sortModel: grid.sortModel,
      filterModel: grid.debouncedFilter,
    }),
    [grid.sortModel, grid.debouncedFilter]
  )

  // ── DataTable instance ──────────────────────────────────────────────────

  const totalRows = grid.pagination?.totalItems ?? 0

  const table = useDataTable({
    data: grid.data || [],
    columns,
    getRowId: (row) => row.id,
    rowCount: totalRows,
    isLoading: grid.loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  // ── Render ──────────────────────────────────────────────────────────────

  // Keep the unused-ref pattern for backward-compat (some tests referenced it)
  useMemo(() => table, [table])

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Purchase Orders</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Server-side data grid with pagination, filtering &amp; sorting
          </Text>
        </div>
      </div>

      {grid.error ? (
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Text className="text-ui-fg-error mb-2">{grid.error}</Text>
          <Button variant="secondary" onClick={grid.refetch}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={FILTER_DEFINITIONS}
            groupByDefinitions={GROUP_BY_DEFINITIONS}
            searchField="po_number"
            searchPlaceholder="Search by PO number..."
            savedViewsKey="po-grid-views"
            csvExport={csvExportConfig}
          />
          <DataTable.Table />
          <DataTable.Pagination
            pageSizes={[10, 25, 50, 100]}
            onPageSizeChange={(size) => {
              // Update DataTable state only — the pagination effect above is
              // the single writer that pushes the change into useServerGrid.
              setPagination((prev) => ({ ...prev, pageIndex: 0, pageSize: size }))
            }}
          />
        </DataTable>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "PO Grid (AG Grid)",
  icon: DocumentText,
})

export default PurchaseOrdersAgGridPage
