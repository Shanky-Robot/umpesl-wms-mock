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
  DocumentSeries,
  PlusMini,
  ArrowPath,
} from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { Link, useNavigate } from "react-router-dom"

interface Contract {
  id: string
  contract_number: string
  vendor_id: string
  title: string
  status: string
  start_date: string
  end_date: string
  total_value: number
  currency: string
  created_at: string
}

interface ContractsResponse {
  contracts: Contract[]
  count: number
  limit: number
  offset: number
}

const statusColors: Record<string, "green" | "blue" | "orange" | "red" | "grey" | "purple"> = {
  draft: "grey",
  active: "green",
  expired: "orange",
  terminated: "red",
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

const isExpiringSoon = (endDate: string) => {
  const end = new Date(endDate)
  const now = new Date()
  const daysUntilExpiry = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  return daysUntilExpiry <= 30 && daysUntilExpiry > 0
}

const columnHelper = createDataTableColumnHelper<Contract>()

const columns = [
  columnHelper.accessor("contract_number", {
    header: "Contract Number",
    enableSorting: true,
    sortLabel: "Contract Number",
    cell: ({ getValue, row }) => (
      <Link to={`/contracts/${row.original.id}`} className="text-ui-fg-interactive hover:underline">
        {getValue()}
      </Link>
    ),
  }),
  columnHelper.accessor("title", {
    header: "Title",
    enableSorting: true,
    sortLabel: "Title",
    sortAscLabel: "A-Z",
    sortDescLabel: "Z-A",
  }),
  columnHelper.accessor("vendor_id", {
    header: "Vendor ID",
    enableSorting: true,
    sortLabel: "Vendor ID",
  }),
  columnHelper.accessor("status", {
    header: "Status",
    enableSorting: true,
    sortLabel: "Status",
    cell: ({ getValue, row }) => (
      <div className="flex items-center gap-2">
        <Badge color={statusColors[getValue()] || "grey"}>
          {getValue()}
        </Badge>
        {getValue() === "active" && isExpiringSoon(row.original.end_date) && (
          <Badge color="orange" size="small">Expiring Soon</Badge>
        )}
      </div>
    ),
  }),
  columnHelper.accessor("start_date", {
    header: "Start Date",
    enableSorting: true,
    sortLabel: "Start Date",
    cell: ({ getValue }) => formatDate(getValue()),
  }),
  columnHelper.accessor("end_date", {
    header: "End Date",
    enableSorting: true,
    sortLabel: "End Date",
    cell: ({ getValue }) => formatDate(getValue()),
  }),
  columnHelper.accessor("total_value", {
    header: "Total Value",
    enableSorting: true,
    sortLabel: "Total Value",
    sortAscLabel: "Low-High",
    sortDescLabel: "High-Low",
    cell: ({ row }) => (
      <Text className="font-medium">
        {formatCurrency(row.original.total_value, row.original.currency)}
      </Text>
    ),
  }),
]

const filterDefinitions: FilterDefinition[] = [
  {
    field: "contract_number",
    label: "Contract Number",
    type: "text",
    placeholder: "Filter by contract number...",
  },
  {
    field: "title",
    label: "Title",
    type: "text",
    placeholder: "Filter by title...",
  },
  {
    field: "vendor_id",
    label: "Vendor ID",
    type: "text",
    placeholder: "Filter by vendor ID...",
  },
  {
    field: "status",
    label: "Status",
    type: "select",
    options: [
      { label: "Draft", value: "draft" },
      { label: "Active", value: "active" },
      { label: "Expired", value: "expired" },
      { label: "Terminated", value: "terminated" },
    ],
  },
  {
    field: "start_date",
    label: "Start Date",
    type: "date",
  },
  {
    field: "end_date",
    label: "End Date",
    type: "date",
  },
  {
    field: "total_value",
    label: "Total Value",
    type: "number",
  },
]

const ContractsPage = () => {
  const navigate = useNavigate()
  const [contracts, setContracts] = useState<Contract[]>([])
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

  const fetchContracts = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      })
      if (statusFilter && statusFilter !== "__all__") {
        params.append("status", statusFilter)
      }

      const response = await fetch(`/admin/contracts?${params}`)
      const data: ContractsResponse = await response.json()
      setContracts(data.contracts)
      setCount(data.count)
    } catch (error) {
      console.error("Failed to fetch contracts:", error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchContracts()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, offset, limit])

  useEffect(() => {
    setOffset(pagination.pageIndex * pagination.pageSize)
    // `limit` drives the fetch, so it has to track the selected page size -
    // otherwise choosing 50 still requests 20 rows while the footer sizes
    // its pages at 50.
    setLimit(pagination.pageSize)
  }, [pagination.pageIndex, pagination.pageSize])

  // Client-side search/filter/sort
  const processedContracts = useMemo(() => {
    let result = [...contracts]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (c) =>
          c.contract_number.toLowerCase().includes(term) ||
          c.title.toLowerCase().includes(term) ||
          c.vendor_id.toLowerCase().includes(term) ||
          c.status.toLowerCase().includes(term)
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
  }, [contracts, search, filtering, sorting])

  const table = useDataTable({
    data: processedContracts,
    columns,
    getRowId: (row) => row.id,
    rowCount: count,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => {
      navigate(`/contracts/${row.id}`)
    },
  })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Contracts</Heading>
          <Text className="text-ui-fg-subtle">
            Manage vendor contracts and agreements
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchContracts}>
            <ArrowPath />
          </IconButton>
          <Link to="/contracts/create">
            <Button variant="primary">
              <PlusMini />
              Create Contract
            </Button>
          </Link>
        </div>
      </div>

      <DataTable instance={table}>
        <DataTable.Toolbar
          filterDefinitions={filterDefinitions}
          searchField="contract_number"
          searchPlaceholder="Search contracts..."
          savedViewsKey="contracts-views"
        />
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Contracts",
  icon: DocumentSeries,
})

const ContractsPageGated = () => (
  <ModuleGate resource="contract" label="Contracts">
    <ContractsPage />
  </ModuleGate>
)

export default ContractsPageGated
