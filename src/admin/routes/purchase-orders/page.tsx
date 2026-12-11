import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { GenerateOrdersButton } from "./generate-orders-dialog"
import {
  Container,
  Heading,
  Button,
  Badge,
  Text,
  IconButton,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import type { FilterDefinition } from "../../types/data-grid.types"
import {
  DocumentText,
  PlusMini,
  ArrowPath,
} from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { Link, useNavigate } from "react-router-dom"

interface PurchaseOrder {
  id: string
  po_number: string
  vendor_id: string
  /** Resolved from `/admin/vendors` — the API returns only the id. */
  vendor_name?: string
  status: string
  order_date: string
  expected_delivery_date: string
  total_amount: number
  currency: string
  created_by: string
  created_at: string
}

interface PurchaseOrdersResponse {
  purchase_orders: PurchaseOrder[]
  count: number
  limit: number
  offset: number
}

const statusColors: Record<string, "green" | "blue" | "orange" | "red" | "grey" | "purple"> = {
  draft: "grey",
  submitted: "blue",
  approved: "green",
  in_progress: "orange",
  partially_delivered: "orange",
  delivered: "green",
  closed: "purple",
  cancelled: "red",
}

const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleDateString()
}

const formatCurrency = (amount: number, currency: string) => {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency || "INR",
  }).format(amount)
}

const columnHelper = createDataTableColumnHelper<PurchaseOrder>()

const columns = [
  columnHelper.accessor("po_number", {
    header: "PO Number",
    enableSorting: true,
    sortLabel: "PO Number",
    cell: ({ getValue, row }) => (
      <Link to={`/purchase-orders/${row.original.id}`} className="text-ui-fg-interactive hover:underline">
        {getValue()}
      </Link>
    ),
  }),
  columnHelper.accessor("vendor_name", {
    header: "Vendor",
    enableSorting: true,
    sortLabel: "Vendor",
    // An id is never a useful answer to "who is this order with". It falls
    // back to the id only when a vendor has been deleted out from under the
    // order, where showing nothing would be worse.
    cell: ({ row }) => (
      <Text>{row.original.vendor_name ?? row.original.vendor_id}</Text>
    ),
  }),
  columnHelper.accessor("status", {
    header: "Status",
    enableSorting: true,
    sortLabel: "Status",
    cell: ({ getValue }) => (
      <Badge color={statusColors[getValue()] || "grey"}>
        {getValue().replace(/_/g, " ")}
      </Badge>
    ),
  }),
  columnHelper.accessor("order_date", {
    header: "Order Date",
    enableSorting: true,
    sortLabel: "Order Date",
    cell: ({ getValue }) => formatDate(getValue()),
  }),
  columnHelper.accessor("expected_delivery_date", {
    header: "Expected Delivery",
    enableSorting: true,
    sortLabel: "Expected Delivery",
    cell: ({ getValue }) => formatDate(getValue()),
  }),
  columnHelper.accessor("total_amount", {
    header: "Total Amount",
    enableSorting: true,
    sortLabel: "Total Amount",
    sortAscLabel: "Low-High",
    sortDescLabel: "High-Low",
    cell: ({ row }) => (
      <Text className="font-medium">
        {formatCurrency(row.original.total_amount, row.original.currency)}
      </Text>
    ),
  }),
]

const filterDefinitions: FilterDefinition[] = [
  {
    field: "po_number",
    label: "PO Number",
    type: "text",
    placeholder: "Filter by PO number...",
  },
  {
    field: "vendor_name",
    label: "Vendor",
    type: "text",
    placeholder: "Filter by vendor...",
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
    field: "order_date",
    label: "Order Date",
    type: "date",
  },
  {
    field: "expected_delivery_date",
    label: "Expected Delivery",
    type: "date",
  },
  {
    field: "total_amount",
    label: "Total Amount",
    type: "number",
  },
]

const PurchaseOrdersPage = () => {
  const navigate = useNavigate()
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>("__all__")
  const [offset, setOffset] = useState(0)
  const [limit, setLimit] = useState(20)

  // DataTable state
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: limit,
  })

  const fetchPurchaseOrders = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      })
      if (statusFilter && statusFilter !== "__all__") {
        params.append("status", statusFilter)
      }

      // Vendors fetched alongside, because the purchase-order API returns
      // only `vendor_id`. One request for the list rather than one per row.
      const [response, vendorRes] = await Promise.all([
        fetch(`/admin/purchase-orders?${params}`),
        fetch("/admin/vendors?limit=200", { credentials: "include" }),
      ])
      const data: PurchaseOrdersResponse = await response.json()

      const vendorNames = new Map<string, string>()
      if (vendorRes.ok) {
        const vendorData = await vendorRes.json()
        for (const vendor of vendorData.vendors ?? []) {
          vendorNames.set(String(vendor.id), String(vendor.name))
        }
      }

      setPurchaseOrders(
        data.purchase_orders.map((po) => ({
          ...po,
          vendor_name: vendorNames.get(po.vendor_id),
        }))
      )
      setCount(data.count)
    } catch (error) {
      console.error("Failed to fetch purchase orders:", error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchPurchaseOrders()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, offset, limit])

  useEffect(() => {
    setOffset(pagination.pageIndex * pagination.pageSize)
    // `limit` drives the fetch, so it has to track the selected page size -
    // otherwise choosing 50 still requests 20 rows while the footer sizes its
    // pages at 50.
    setLimit(pagination.pageSize)
  }, [pagination.pageIndex, pagination.pageSize])

  // Client-side search/filter/sort
  const processedOrders = useMemo(() => {
    let result = [...purchaseOrders]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (po) =>
          po.po_number.toLowerCase().includes(term) ||
          (po.vendor_name ?? po.vendor_id).toLowerCase().includes(term) ||
          po.status.toLowerCase().includes(term)
      )
    }

    for (const [field, value] of Object.entries(filtering)) {
      if (!value) continue
      result = result.filter((row) => {
        const cellVal = String(
          (row as unknown as Record<string, unknown>)[field] ?? ""
        ).toLowerCase()
        if (typeof value === "string") return cellVal.includes(value.toLowerCase())
        if (typeof value === "object" && "$eq" in value) return cellVal === String(value.$eq).toLowerCase()
        if (typeof value === "object" && "$gt" in value) return Number(cellVal) > Number(value.$gt)
        if (typeof value === "object" && "$lt" in value) return Number(cellVal) < Number(value.$lt)
        return true
      })
    }

    if (sorting) {
      const { id, desc } = sorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[id] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[id] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }

    return result
  }, [purchaseOrders, search, filtering, sorting])

  const table = useDataTable({
    data: processedOrders,
    columns,
    getRowId: (row) => row.id,
    rowCount: count,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => {
      navigate(`/purchase-orders/${row.id}`)
    },
  })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Purchase Orders</Heading>
          <Text className="text-ui-fg-subtle">
            Manage purchase orders and track deliveries
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchPurchaseOrders}>
            <ArrowPath />
          </IconButton>
          {/* Gated on the same entitlement as the suggestions list: raising
              orders from demand is the rule being evaluated, acted upon. */}
          <PermissionGate resource="reorder_rule" action="evaluate">
            <GenerateOrdersButton onDone={fetchPurchaseOrders} />
          </PermissionGate>
          <Link to="/purchase-orders/create">
            <Button variant="primary">
              <PlusMini />
              Create Purchase Order
            </Button>
          </Link>
        </div>
      </div>

      <DataTable instance={table}>
        <DataTable.Toolbar
          filterDefinitions={filterDefinitions}
          searchField="po_number"
          searchPlaceholder="Search purchase orders..."
          savedViewsKey="purchase-orders-views"
        />
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Purchase Orders",
  icon: DocumentText,
})

const PurchaseOrdersPageGated = () => (
  <ModuleGate resource="purchase_order" label="Purchase Orders">
    <PurchaseOrdersPage />
  </ModuleGate>
)

export default PurchaseOrdersPageGated
