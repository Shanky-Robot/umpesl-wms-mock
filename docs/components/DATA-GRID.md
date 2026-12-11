# DataGrid Component

**Location:** `src/admin/components/data-grid/DataGrid.tsx`

The `<DataGrid>` component is the standard way to render data tables in the admin dashboard. It wraps AG Grid Community v35 and provides automatic Medusa dark/light theme switching, infinite scroll, filtering, sorting, and consistent styling out of the box.

Every listing/grid page in every module **must** use this component. Do not use Medusa UI `<Table>`, plain HTML tables, or raw `<AgGridReact>` directly.

---

## Table of Contents

1. [Quick Start](#quick-start)
2. [Imports](#imports)
3. [Props Reference](#props-reference)
4. [Column Definitions](#column-definitions)
5. [Freezing (Pinning) Columns](#freezing-pinning-columns)
6. [Datasource](#datasource)
7. [Column Types](#column-types)
   - [Text Columns](#text-columns)
   - [Number Columns](#number-columns)
   - [Date Columns](#date-columns)
   - [Badge / Status Columns](#badge--status-columns)
   - [Currency Columns](#currency-columns)
8. [Custom Cell Renderers](#custom-cell-renderers)
9. [Value Formatters](#value-formatters)
10. [Accessing the Grid API](#accessing-the-grid-api)
11. [Page Layout Pattern](#page-layout-pattern)
12. [Full Example: Vendor List Page](#full-example-vendor-list-page)
13. [What the Component Handles for You](#what-the-component-handles-for-you)
14. [What You Must Provide](#what-you-must-provide)
15. [Common Mistakes](#common-mistakes)

---

## Quick Start

The minimum code to render a data grid:

```tsx
import { useMemo } from "react"
import type { IDatasource, IGetRowsParams } from "ag-grid-community"
import { DataGrid } from "../../components/data-grid/DataGrid"
import type { DataGridColumn } from "../../components/data-grid/DataGrid"

interface MyRow {
  id: string
  name: string
  email: string
}

const COLUMNS: DataGridColumn<MyRow>[] = [
  { headerName: "Name",  field: "name",  filter: "agTextColumnFilter", sortable: true },
  { headerName: "Email", field: "email", filter: "agTextColumnFilter", sortable: true },
]

function MyPage() {
  const datasource: IDatasource = useMemo(() => ({
    getRows: (params: IGetRowsParams) => {
      fetch(`/admin/my-entity?offset=${params.startRow}&limit=${params.endRow - params.startRow}`)
        .then((res) => res.json())
        .then((data) => {
          params.successCallback(data.rows, data.count)
        })
    },
  }), [])

  return <DataGrid<MyRow> columns={COLUMNS} datasource={datasource} />
}
```

That's it. The component handles theme switching, module registration, scrollbar styling, row hover transitions, and the infinite scroll row model.

---

## Imports

```tsx
// The component and its column type
import { DataGrid } from "../../components/data-grid/DataGrid"
import type { DataGridColumn } from "../../components/data-grid/DataGrid"

// AG Grid types you'll need for datasource and renderers
import type {
  IDatasource,
  IGetRowsParams,
  ICellRendererParams,
  ValueFormatterParams,
} from "ag-grid-community"

// For accessing the grid API via ref
import { AgGridReact } from "ag-grid-react"
```

> **Important:** Never import AG Grid modules like `ModuleRegistry`, `InfiniteRowModelModule`, etc. in your page files. The `DataGrid` component registers them internally.

---

## Props Reference

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `columns` | `DataGridColumn<T>[]` | **(required)** | Column definitions. Extends AG Grid's `ColDef` with `frozen` instead of `pinned`. |
| `datasource` | `IDatasource` | **(required)** | AG Grid infinite row model datasource. Provides rows to the grid on demand. |
| `cacheBlockSize` | `number` | `50` | Number of rows fetched per request. |
| `maxBlocksInCache` | `number` | `10` | Max number of blocks kept in memory. Older blocks are discarded. |
| `initialRowCount` | `number` | `100` | Initial row count hint for scrollbar sizing before data loads. |
| `height` | `string` | `"calc(100vh - 200px)"` | CSS height of the grid container. |
| `rowSelection` | `"single" \| "multiple"` | `"multiple"` | Row selection mode. |
| `onGridReady` | `(event: GridReadyEvent) => void` | `undefined` | Callback fired when the grid is fully initialized. |
| `gridRef` | `React.RefObject<AgGridReact<T>>` | `undefined` | Ref to access the underlying AG Grid API. |
| `className` | `string` | `undefined` | Additional CSS class on the grid wrapper `div`. |

---

## Column Definitions

The `DataGridColumn<T>` type extends AG Grid's `ColDef<T>` with one change: `pinned` is replaced by `frozen`.

Every column should have at minimum:

```tsx
{
  headerName: "Display Label",  // What the user sees in the header
  field: "field_name",          // Key in your row data object
  filter: "agTextColumnFilter", // Filter type (see Column Types below)
  sortable: true,               // Enable column sorting
}
```

### Optional column properties you'll commonly use

| Property | Type | Description |
|----------|------|-------------|
| `width` | `number` | Fixed width in pixels |
| `minWidth` | `number` | Minimum width (column can grow) |
| `frozen` | `"left" \| "right"` | Pin/freeze the column to one side |
| `cellRenderer` | `(params) => JSX.Element` | Custom React component for cell display |
| `valueFormatter` | `(params) => string` | Format the raw value for display |
| `cellStyle` | `object` | Inline styles on the cell |
| `type` | `"rightAligned"` | Right-align the cell content (use for numbers) |
| `filterParams` | `object` | Additional filter configuration |

---

## Freezing (Pinning) Columns

To freeze a column so it stays visible while scrolling horizontally, use the `frozen` property:

```tsx
const COLUMNS: DataGridColumn<MyRow>[] = [
  {
    headerName: "ID",
    field: "id",
    frozen: "left",    // Stays pinned to the left edge
    width: 120,
  },
  // ... other scrollable columns ...
  {
    headerName: "Actions",
    field: "actions",
    frozen: "right",   // Stays pinned to the right edge
    width: 100,
  },
]
```

- `frozen: "left"` — column sticks to the left side
- `frozen: "right"` — column sticks to the right side
- No `frozen` property — column scrolls normally

Typically, freeze the primary identifier column (e.g., PO Number, Invoice ID) to the left so users always see what row they're looking at.

---

## Datasource

The datasource is an object with a `getRows` method. AG Grid calls this whenever it needs more rows (initial load, scrolling, sorting, or filtering).

### Basic pattern (API call)

```tsx
const datasource: IDatasource = useMemo(() => ({
  getRows: (params: IGetRowsParams) => {
    // params.startRow    — first row index needed
    // params.endRow      — last row index needed (exclusive)
    // params.sortModel   — array of { colId, sort: "asc"|"desc" }
    // params.filterModel — object keyed by field name with filter details

    const queryParams = new URLSearchParams({
      offset: String(params.startRow),
      limit: String(params.endRow - params.startRow),
    })

    // Pass sort model
    if (params.sortModel.length > 0) {
      queryParams.set("sort_field", params.sortModel[0].colId)
      queryParams.set("sort_order", params.sortModel[0].sort)
    }

    fetch(`/admin/my-entity?${queryParams}`)
      .then((res) => res.json())
      .then((data) => {
        // rows: the array of row objects for this page
        // totalCount: total number of rows matching filters (for scrollbar)
        params.successCallback(data.rows, data.count)
      })
      .catch(() => {
        params.failCallback()
      })
  },
}), [])
```

### Key rules

1. **Always wrap in `useMemo`** — prevents the grid from resetting on every render.
2. **Call `successCallback`** with `(rows, totalRowCount)` — the total count sizes the scrollbar correctly.
3. **Call `failCallback`** on errors — otherwise the grid hangs in a loading state.
4. **Handle `sortModel` and `filterModel`** — pass them to your API so the server does the sorting/filtering.

### Filter model format

The `filterModel` object is keyed by field name. Each value depends on the filter type:

**Text filter:**
```json
{ "filterType": "text", "type": "contains", "filter": "search term" }
```

**Number filter:**
```json
{ "filterType": "number", "type": "greaterThan", "filter": 1000 }
```

**Date filter:**
```json
{ "filterType": "date", "type": "inRange", "dateFrom": "2025-01-01", "dateTo": "2025-12-31" }
```

---

## Column Types

### Text Columns

For string fields (names, codes, labels):

```tsx
{
  headerName: "Vendor Name",
  field: "vendor_name",
  filter: "agTextColumnFilter",
  sortable: true,
  minWidth: 200,
}
```

The text filter supports: contains, equals, startsWith, endsWith, notContains.

### Number Columns

For numeric fields (quantities, counts):

```tsx
{
  headerName: "Line Items",
  field: "line_item_count",
  filter: "agNumberColumnFilter",
  sortable: true,
  width: 120,
  type: "rightAligned",
}
```

Always use `type: "rightAligned"` for number columns. The number filter supports: equals, notEqual, lessThan, greaterThan, lessThanOrEqual, greaterThanOrEqual, inRange.

### Date Columns

For date fields, you **must** provide a `comparator` in `filterParams`:

```tsx
const dateFilterComparator = (filterDate: Date, cellValue: string) => {
  if (!cellValue) return -1
  const cellDate = new Date(cellValue)
  if (cellDate < filterDate) return -1
  if (cellDate > filterDate) return 1
  return 0
}

// In your columns array:
{
  headerName: "Order Date",
  field: "order_date",
  filter: "agDateColumnFilter",
  filterParams: { comparator: dateFilterComparator },
  sortable: true,
  valueFormatter: dateFormatter,  // See Value Formatters section
  width: 150,
}
```

The `dateFilterComparator` function above can be copied and reused across all your date columns.

### Badge / Status Columns

For enum/status fields, use a custom cell renderer with Medusa's `<Badge>`:

```tsx
import { Badge } from "@medusajs/ui"
import type { ICellRendererParams } from "ag-grid-community"

const STATUS_COLORS: Record<string, "green" | "blue" | "orange" | "red" | "grey"> = {
  active: "green",
  pending: "orange",
  inactive: "grey",
  rejected: "red",
}

function StatusRenderer(params: ICellRendererParams) {
  if (!params.value) return null
  const label = params.value.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())
  return (
    <Badge color={STATUS_COLORS[params.value] || "grey"} size="small">
      {label}
    </Badge>
  )
}

// In your columns array:
{
  headerName: "Status",
  field: "status",
  filter: "agTextColumnFilter",
  sortable: true,
  cellRenderer: StatusRenderer,
  width: 150,
}
```

### Currency Columns

For monetary amounts, use a `valueFormatter`:

```tsx
function currencyFormatter(params: ValueFormatterParams): string {
  if (params.value == null) return ""
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(params.value)
}

// In your columns array:
{
  headerName: "Total Amount",
  field: "total_amount",
  filter: "agNumberColumnFilter",
  sortable: true,
  valueFormatter: currencyFormatter,
  width: 160,
  type: "rightAligned",
}
```

---

## Custom Cell Renderers

Cell renderers are React functions that receive `ICellRendererParams` and return JSX:

```tsx
import type { ICellRendererParams } from "ag-grid-community"

function MyRenderer(params: ICellRendererParams) {
  if (!params.value) return null
  return <span style={{ color: "blue" }}>{params.value}</span>
}
```

### Rules for cell renderers

1. Always handle `null`/`undefined` values — return `null` early.
2. Use Medusa UI components (`Badge`, `Text`, etc.) for consistency.
3. Keep renderers lightweight — they are called for every visible cell on every render cycle.
4. Define renderers **outside** the page component (at module scope) to avoid re-creating them on each render.

---

## Value Formatters

Value formatters transform the raw cell value into a display string. They do NOT change the underlying data (filters and sorting still use the raw value).

```tsx
import type { ValueFormatterParams } from "ag-grid-community"

function dateFormatter(params: ValueFormatterParams): string {
  if (!params.value) return ""
  return new Date(params.value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}
```

---

## Accessing the Grid API

To access the AG Grid API (e.g., for programmatic CSV export, refreshing data, etc.), pass a `gridRef`:

```tsx
import { useRef } from "react"
import { AgGridReact } from "ag-grid-react"

function MyPage() {
  const gridRef = useRef<AgGridReact>(null)

  const refreshData = () => {
    gridRef.current?.api?.purgeInfiniteCache()
  }

  return (
    <>
      <button onClick={refreshData}>Refresh</button>
      <DataGrid<MyRow>
        gridRef={gridRef}
        columns={COLUMNS}
        datasource={datasource}
      />
    </>
  )
}
```

Common API methods:

| Method | Description |
|--------|-------------|
| `api.purgeInfiniteCache()` | Clear cache and re-fetch all visible rows |
| `api.exportDataAsCsv()` | Export loaded rows to CSV (only cache blocks in memory) |
| `api.setFilterModel(model)` | Programmatically set filters |
| `api.getFilterModel()` | Get current filter state |
| `api.deselectAll()` | Clear row selection |

---

## Page Layout Pattern

Every grid page should follow this layout structure using Medusa UI:

```tsx
import { Container, Heading, Text, Button } from "@medusajs/ui"
import { defineRouteConfig } from "@medusajs/admin-sdk"
import { SomeIcon } from "@medusajs/icons"

const MyListPage = () => {
  // ... datasource, columns, etc.

  return (
    <Container className="divide-y p-0">
      {/* Header row */}
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Page Title</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Brief description of what this list shows
          </Text>
        </div>
        <div className="flex items-center gap-3">
          {/* Action buttons (export, create, etc.) */}
          <Button variant="secondary" size="small">Export</Button>
        </div>
      </div>

      {/* Grid */}
      <div className="p-0">
        <DataGrid<MyRow> columns={COLUMNS} datasource={datasource} />
      </div>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Sidebar Label",
  icon: SomeIcon,
})

export default MyListPage
```

---

## Full Example: Vendor List Page

This is a complete, copy-pasteable example for a hypothetical Vendor list page:

```tsx
import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Container, Heading, Text, Badge } from "@medusajs/ui"
import { Buildings } from "@medusajs/icons"
import { useMemo } from "react"
import type {
  IDatasource,
  IGetRowsParams,
  ICellRendererParams,
  ValueFormatterParams,
} from "ag-grid-community"

import { DataGrid } from "../../components/data-grid/DataGrid"
import type { DataGridColumn } from "../../components/data-grid/DataGrid"

// ── Row type ──────────────────────────────────────────────────────────────────

interface VendorRow {
  id: string
  vendor_code: string
  name: string
  category: string
  status: string
  contact_email: string
  total_orders: number
  rating: number
  registered_date: string
}

// ── Cell Renderers ────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, "green" | "orange" | "red" | "grey"> = {
  active: "green",
  pending_approval: "orange",
  suspended: "red",
  inactive: "grey",
}

function capitalize(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

function StatusRenderer(params: ICellRendererParams) {
  if (!params.value) return null
  return (
    <Badge color={STATUS_COLORS[params.value] || "grey"} size="small">
      {capitalize(params.value)}
    </Badge>
  )
}

// ── Value Formatters ──────────────────────────────────────────────────────────

function dateFormatter(params: ValueFormatterParams): string {
  if (!params.value) return ""
  return new Date(params.value).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
  })
}

const dateFilterComparator = (filterDate: Date, cellValue: string) => {
  if (!cellValue) return -1
  const cellDate = new Date(cellValue)
  if (cellDate < filterDate) return -1
  if (cellDate > filterDate) return 1
  return 0
}

// ── Column Definitions ────────────────────────────────────────────────────────

const COLUMNS: DataGridColumn<VendorRow>[] = [
  {
    headerName: "Vendor Code",
    field: "vendor_code",
    filter: "agTextColumnFilter",
    sortable: true,
    frozen: "left",
    width: 140,
    cellStyle: { fontWeight: 600 },
  },
  {
    headerName: "Name",
    field: "name",
    filter: "agTextColumnFilter",
    sortable: true,
    minWidth: 220,
  },
  {
    headerName: "Category",
    field: "category",
    filter: "agTextColumnFilter",
    sortable: true,
    width: 160,
  },
  {
    headerName: "Status",
    field: "status",
    filter: "agTextColumnFilter",
    sortable: true,
    cellRenderer: StatusRenderer,
    width: 160,
  },
  {
    headerName: "Contact Email",
    field: "contact_email",
    filter: "agTextColumnFilter",
    sortable: true,
    minWidth: 220,
  },
  {
    headerName: "Total Orders",
    field: "total_orders",
    filter: "agNumberColumnFilter",
    sortable: true,
    width: 130,
    type: "rightAligned",
  },
  {
    headerName: "Rating",
    field: "rating",
    filter: "agNumberColumnFilter",
    sortable: true,
    width: 100,
    type: "rightAligned",
  },
  {
    headerName: "Registered",
    field: "registered_date",
    filter: "agDateColumnFilter",
    filterParams: { comparator: dateFilterComparator },
    sortable: true,
    valueFormatter: dateFormatter,
    width: 150,
  },
]

// ── Page Component ────────────────────────────────────────────────────────────

const VendorListPage = () => {
  const datasource: IDatasource = useMemo(() => ({
    getRows: (params: IGetRowsParams) => {
      const query = new URLSearchParams({
        offset: String(params.startRow),
        limit: String(params.endRow - params.startRow),
      })

      if (params.sortModel.length > 0) {
        query.set("order", `${params.sortModel[0].colId}:${params.sortModel[0].sort}`)
      }

      fetch(`/admin/vendors?${query}`, {
        credentials: "include",
      })
        .then((res) => res.json())
        .then((data) => {
          params.successCallback(data.vendors, data.count)
        })
        .catch(() => params.failCallback())
    },
  }), [])

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Vendors</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Manage registered vendors and suppliers
          </Text>
        </div>
      </div>

      <div className="p-0">
        <DataGrid<VendorRow> columns={COLUMNS} datasource={datasource} />
      </div>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Vendors",
  icon: Buildings,
})

export default VendorListPage
```

---

## What the Component Handles for You

You do **not** need to worry about any of the following — they are built into `<DataGrid>`:

- AG Grid module registration (InfiniteRowModel, filters, CSV export, etc.)
- Dark/light theme switching (watches `<html class="dark">` via MutationObserver)
- Medusa color palette (backgrounds, text, borders, accents, hover states)
- Font styling (Inter, uppercase headers, letter-spacing)
- Scrollbar styling
- Row hover transitions
- Cell focus outline removal
- Border radius on the grid container
- Default column behavior (resizable, floating filters enabled)

---

## What You Must Provide

Each page that uses `<DataGrid>` is responsible for:

1. **Row type interface** — TypeScript interface matching your API response shape
2. **Column definitions** — the `DataGridColumn<T>[]` array with field mappings
3. **Datasource** — the `IDatasource` object that fetches data from your API
4. **Cell renderers** — any custom renderers for badges, links, etc.
5. **Value formatters** — for dates, currencies, percentages, etc.
6. **Page layout** — the `Container`, `Heading`, and any action buttons wrapping the grid

---

## Common Mistakes

| Mistake | Fix |
|---------|-----|
| Importing `ModuleRegistry` or AG Grid modules in your page | Don't. `DataGrid` handles registration. Only import types. |
| Creating a datasource inline without `useMemo` | Wrap in `useMemo(() => ..., [])` to prevent infinite re-fetching. |
| Using `pinned` instead of `frozen` | The `DataGridColumn` type uses `frozen` — it maps to `pinned` internally. |
| Forgetting `type: "rightAligned"` on number columns | Numbers should be right-aligned for readability. |
| Defining cell renderers inside the component function | Define them at module scope (outside the component) to avoid re-creation. |
| Not handling null in cell renderers | Always `if (!params.value) return null` at the top. |
| Hardcoding theme colors in page CSS | Never override theme colors — they are managed in `DataGrid.tsx`. |
| Forgetting `comparator` on date filter columns | Date filters require a comparator function to work correctly. |
| Calling `params.successCallback` without `totalCount` | The scrollbar won't size correctly. Always pass the total. |
