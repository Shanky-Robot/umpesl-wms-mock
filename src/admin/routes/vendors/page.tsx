import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ModuleGate } from "../../components/permission-gate"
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
  Users,
  PlusMini,
  ArrowPath,
} from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { Link, useNavigate } from "react-router-dom"

interface Vendor {
  id: string
  vendor_code: string
  name: string
  legal_name: string
  vendor_type: string
  status: string
  city: string
  state: string
  gst_number: string | null
  msme_registered: boolean
  msme_category: string | null
  rating: number | null
  total_orders: number
  primary_contact_name: string
  primary_contact_email: string
  primary_contact_phone: string
  created_at: string
}

const statusColors: Record<string, "green" | "blue" | "orange" | "red" | "grey" | "purple"> = {
  pending_approval: "blue",
  active: "green",
  inactive: "grey",
  blacklisted: "red",
}

const vendorTypeLabels: Record<string, string> = {
  manufacturer: "Manufacturer",
  distributor: "Distributor",
  service_provider: "Service Provider",
  oem: "OEM",
}

const columnHelper = createDataTableColumnHelper<Vendor>()

const columns = [
  columnHelper.accessor("vendor_code", {
    header: "Vendor Code",
    enableSorting: true,
    sortLabel: "Vendor Code",
    cell: ({ getValue, row }) => (
      <Link to={`/vendors/${row.original.id}`} className="text-ui-fg-interactive hover:underline">
        {getValue()}
      </Link>
    ),
  }),
  columnHelper.accessor("name", {
    header: "Name",
    enableSorting: true,
    sortLabel: "Name",
    sortAscLabel: "A-Z",
    sortDescLabel: "Z-A",
    cell: ({ row }) => (
      <div>
        <Text className="font-medium">{row.original.name}</Text>
        <Text className="text-ui-fg-subtle text-xs">{row.original.primary_contact_name}</Text>
      </div>
    ),
  }),
  columnHelper.accessor("vendor_type", {
    header: "Type",
    enableSorting: true,
    sortLabel: "Type",
    cell: ({ getValue }) => <>{vendorTypeLabels[getValue()] || getValue() || "-"}</>,
  }),
  columnHelper.display({
    id: "location",
    header: "Location",
    cell: ({ row }) =>
      [row.original.city, row.original.state].filter(Boolean).join(", ") || "-",
  }),
  columnHelper.accessor("status", {
    header: "Status",
    enableSorting: true,
    sortLabel: "Status",
    cell: ({ getValue }) => (
      <Badge color={statusColors[getValue()] || "grey"}>
        {(getValue() || "unknown").replace(/_/g, " ")}
      </Badge>
    ),
  }),
  columnHelper.display({
    id: "msme",
    header: "MSME",
    cell: ({ row }) =>
      row.original.msme_registered ? (
        <Badge color="purple" size="small">
          {row.original.msme_category?.toUpperCase() || "Yes"}
        </Badge>
      ) : (
        <Text className="text-ui-fg-muted">-</Text>
      ),
  }),
  columnHelper.accessor("rating", {
    header: "Rating",
    enableSorting: true,
    sortLabel: "Rating",
    cell: ({ getValue }) => {
      const rating = getValue()
      if (!rating) return <Text className="text-ui-fg-muted">-</Text>
      const stars = "\u2605".repeat(Math.round(rating)) + "\u2606".repeat(5 - Math.round(rating))
      return <Text className="text-yellow-500">{stars}</Text>
    },
  }),
  columnHelper.accessor("total_orders", {
    header: "Orders",
    enableSorting: true,
    sortLabel: "Orders",
    sortAscLabel: "Low-High",
    sortDescLabel: "High-Low",
    cell: ({ getValue }) => <>{getValue() ?? 0}</>,
  }),
]

const filterDefinitions: FilterDefinition[] = [
  {
    field: "name",
    label: "Name",
    type: "text",
    placeholder: "Filter by name...",
  },
  {
    field: "vendor_code",
    label: "Vendor Code",
    type: "text",
    placeholder: "Filter by vendor code...",
  },
  {
    field: "vendor_type",
    label: "Type",
    type: "select",
    options: [
      { label: "Manufacturer", value: "manufacturer" },
      { label: "Distributor", value: "distributor" },
      { label: "Service Provider", value: "service_provider" },
      { label: "OEM", value: "oem" },
    ],
  },
  {
    field: "status",
    label: "Status",
    type: "select",
    options: [
      { label: "Pending Approval", value: "pending_approval" },
      { label: "Active", value: "active" },
      { label: "Inactive", value: "inactive" },
      { label: "Blacklisted", value: "blacklisted" },
    ],
  },
  {
    field: "msme_registered",
    label: "MSME Registered",
    type: "boolean",
  },
  {
    field: "rating",
    label: "Rating",
    type: "number",
  },
  {
    field: "total_orders",
    label: "Orders",
    type: "number",
  },
]

const VendorsPage = () => {
  const navigate = useNavigate()
  const [vendors, setVendors] = useState<Vendor[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<string>("__all__")
  const [typeFilter, setTypeFilter] = useState<string>("__all__")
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

  const fetchVendors = async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      })
      if (statusFilter && statusFilter !== "__all__") {
        params.append("status", statusFilter)
      }
      if (typeFilter && typeFilter !== "__all__") {
        params.append("vendor_type", typeFilter)
      }
      if (search) {
        params.append("q", search)
      }

      const response = await fetch(`/admin/vendors?${params}`)
      const data = await response.json()

      if (!response.ok) {
        setError(data.message || data.error || `Error ${response.status}`)
        setVendors([])
        setCount(0)
        return
      }

      setVendors((data.vendors || []).filter(Boolean))
      setCount(data.count ?? 0)
    } catch (err) {
      console.error("Failed to fetch vendors:", err)
      setError("Failed to load vendors. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchVendors()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, typeFilter, offset, limit])

  // Sync pagination to offset
  useEffect(() => {
    setOffset(pagination.pageIndex * pagination.pageSize)
    // `limit` drives the fetch, so it has to track the selected page size -
    // otherwise choosing 50 still requests 20 rows while the footer sizes
    // its pages at 50.
    setLimit(pagination.pageSize)
  }, [pagination.pageIndex, pagination.pageSize])

  // Client-side filtering/sorting on fetched data
  const processedVendors = useMemo(() => {
    let result = [...vendors]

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
  }, [vendors, filtering, sorting])

  const table = useDataTable({
    data: processedVendors,
    columns,
    getRowId: (row) => row.id,
    rowCount: count,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => {
      navigate(`/vendors/${row.id}`)
    },
  })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Vendors</Heading>
          <Text className="text-ui-fg-subtle">
            Manage vendor information and compliance
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchVendors}>
            <ArrowPath />
          </IconButton>
          <Link to="/vendors/create">
            <Button variant="primary">
              <PlusMini />
              Add Vendor
            </Button>
          </Link>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Text className="text-ui-fg-error mb-2">{error}</Text>
          <Button variant="secondary" onClick={fetchVendors}>Retry</Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="name"
            searchPlaceholder="Search vendors..."
            savedViewsKey="vendors-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Vendors",
  icon: Users,
})

const VendorsPageGated = () => (
  <ModuleGate resource="vendor" label="Vendors">
    <VendorsPage />
  </ModuleGate>
)

export default VendorsPageGated
