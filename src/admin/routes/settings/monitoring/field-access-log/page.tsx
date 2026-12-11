import { useEffect, useState, useCallback, useMemo } from "react"
import {
  Container,
  Heading,
  Text,
  Button,
  Badge,
  Select,
  Input,
  Label,
  toast,
  Toaster,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import type { FilterDefinition } from "../../../../types/data-grid.types"
import { defineRouteConfig } from "@medusajs/admin-sdk"
import { MONITORING_SECTION } from "../constants"
import { ModuleGate } from "../../../../components/permission-gate"

interface FieldAccessLogEntry {
  id: string
  user_id: string
  role_ids: string[]
  module: string
  record_id: string
  field_name: string
  access_type: string
  permission_applied: string
  access_granted: boolean
  denial_reason: string | null
  ip_address: string | null
  created_at: string
}

const DEFAULT_PAGE_SIZE = 10

const columnHelper = createDataTableColumnHelper<FieldAccessLogEntry>()

const columns = [
  columnHelper.accessor("created_at", {
    header: "Timestamp",
    enableSorting: true,
    sortLabel: "Timestamp",
    cell: ({ getValue }) => (
      <Text className="text-xs">
        {new Date(getValue()).toLocaleString()}
      </Text>
    ),
  }),
  columnHelper.accessor("user_id", {
    header: "User",
    enableSorting: true,
    sortLabel: "User",
    cell: ({ getValue }) => (
      <Text className="font-mono text-xs">
        {getValue().slice(0, 12)}...
      </Text>
    ),
  }),
  columnHelper.accessor("module", {
    header: "Module",
    enableSorting: true,
    sortLabel: "Module",
    cell: ({ row }) => (
      <div>
        <Text className="text-sm">{row.original.module}</Text>
        <Text className="text-ui-fg-muted font-mono text-xs">
          {row.original.record_id.slice(0, 12)}...
        </Text>
      </div>
    ),
  }),
  columnHelper.accessor("field_name", {
    header: "Field",
    enableSorting: true,
    sortLabel: "Field",
    cell: ({ getValue }) => (
      <Text className="font-mono text-sm">{getValue()}</Text>
    ),
  }),
  columnHelper.accessor("access_type", {
    header: "Access Type",
    enableSorting: true,
    sortLabel: "Access Type",
    cell: ({ getValue }) => (
      <Badge color="grey" size="small">
        {getValue()}
      </Badge>
    ),
  }),
  columnHelper.accessor("permission_applied", {
    header: "Permission",
    enableSorting: true,
    sortLabel: "Permission",
    cell: ({ getValue }) => (
      <Badge color="blue" size="small">
        {getValue()}
      </Badge>
    ),
  }),
  columnHelper.accessor("access_granted", {
    header: "Result",
    enableSorting: true,
    sortLabel: "Result",
    cell: ({ getValue }) => (
      <Badge
        color={getValue() ? "green" : "red"}
        size="small"
      >
        {getValue() ? "Granted" : "Denied"}
      </Badge>
    ),
  }),
  columnHelper.accessor("denial_reason", {
    header: "Reason",
    cell: ({ getValue }) => (
      <Text className="text-ui-fg-subtle max-w-[180px] truncate text-xs">
        {getValue() || "-"}
      </Text>
    ),
  }),
]

const filterDefinitions: FilterDefinition[] = [
  {
    field: "field_name",
    label: "Field",
    type: "text",
    placeholder: "Filter by field name...",
  },
  {
    field: "module",
    label: "Module",
    type: "select",
    options: [
      { label: "Purchase Orders", value: "purchase_order" },
      { label: "Vendors", value: "vendor" },
      { label: "Contracts", value: "contract" },
      { label: "Documents", value: "document" },
    ],
  },
  {
    field: "access_type",
    label: "Access Type",
    type: "text",
    placeholder: "Filter by access type...",
  },
  {
    field: "permission_applied",
    label: "Permission",
    type: "select",
    options: [
      { label: "Hidden", value: "hidden" },
      { label: "Masked", value: "masked" },
      { label: "View", value: "view" },
      { label: "Edit", value: "edit" },
      { label: "Full", value: "full" },
    ],
  },
  {
    field: "access_granted",
    label: "Granted",
    type: "boolean",
  },
  {
    field: "created_at",
    label: "Timestamp",
    type: "date",
  },
]

const FieldAccessLogPage = () => {
  const [logs, setLogs] = useState<FieldAccessLogEntry[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)

  // Server-side filters
  const [moduleFilter, setModuleFilter] = useState("__all__")
  const [grantedFilter, setGrantedFilter] = useState("__all__")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")

  // DataTable state
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_PAGE_SIZE,
  })

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      params.set("limit", String(pagination.pageSize))
      params.set("offset", String(offset))
      if (moduleFilter !== "__all__") params.set("module", moduleFilter)
      if (grantedFilter !== "__all__")
        params.set("access_granted", grantedFilter)
      if (dateFrom) params.set("from", dateFrom)
      if (dateTo) params.set("to", dateTo)

      const response = await fetch(`/admin/field-access-log?${params}`)
      const data = await response.json()
      setLogs(data.logs || [])
      setCount(data.count || 0)
    } catch {
      toast.error("Failed to load field access logs")
    } finally {
      setLoading(false)
    }
  }, [offset, pagination.pageSize, moduleFilter, grantedFilter, dateFrom, dateTo])

  useEffect(() => {
    fetchLogs()
  }, [fetchLogs])

  useEffect(() => {
    setOffset(pagination.pageIndex * pagination.pageSize)
  }, [pagination.pageIndex, pagination.pageSize])

  const handleClearFilters = () => {
    setModuleFilter("__all__")
    setGrantedFilter("__all__")
    setDateFrom("")
    setDateTo("")
    setOffset(0)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  // Client-side search/filter/sort on top of server-fetched data
  const processedLogs = useMemo(() => {
    let result = [...logs]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (log) =>
          log.user_id.toLowerCase().includes(term) ||
          log.module.toLowerCase().includes(term) ||
          log.field_name.toLowerCase().includes(term) ||
          log.access_type.toLowerCase().includes(term) ||
          log.record_id.toLowerCase().includes(term)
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
  }, [logs, search, filtering, sorting])

  const pagedLogs = useMemo(
    () =>
      processedLogs.slice(
        pagination.pageIndex * pagination.pageSize,
        (pagination.pageIndex + 1) * pagination.pageSize
      ),
    [processedLogs, pagination]
  )

  const table = useDataTable({
    data: pagedLogs,
    columns,
    getRowId: (row) => row.id,
    rowCount: count,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header */}
      <div className="px-6 py-4">
        <Heading level="h1">Field Access Log</Heading>
        <Text className="text-ui-fg-subtle">
          Audit trail for field-level access to sensitive data
        </Text>
      </div>

      {/* Server-side Filters */}
      <div className="flex flex-wrap items-end gap-3 px-6 py-4">
        <div>
          <Label className="text-xs">Module</Label>
          <Select
            value={moduleFilter}
            onValueChange={(v) => {
              setModuleFilter(v)
              setOffset(0)
              setPagination((prev) => ({ ...prev, pageIndex: 0 }))
            }}
          >
            <Select.Trigger className="mt-1 w-[160px]">
              <Select.Value placeholder="All" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="__all__">All Modules</Select.Item>
              <Select.Item value="purchase_order">Purchase Orders</Select.Item>
              <Select.Item value="vendor">Vendors</Select.Item>
              <Select.Item value="contract">Contracts</Select.Item>
              <Select.Item value="document">Documents</Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Access</Label>
          <Select
            value={grantedFilter}
            onValueChange={(v) => {
              setGrantedFilter(v)
              setOffset(0)
              setPagination((prev) => ({ ...prev, pageIndex: 0 }))
            }}
          >
            <Select.Trigger className="mt-1 w-[130px]">
              <Select.Value placeholder="All" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="__all__">All</Select.Item>
              <Select.Item value="true">Granted</Select.Item>
              <Select.Item value="false">Denied</Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div>
          <Label className="text-xs">From</Label>
          <Input
            type="date"
            className="mt-1"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
        </div>
        <div>
          <Label className="text-xs">To</Label>
          <Input
            type="date"
            className="mt-1"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
        <Button
          variant="transparent"
          size="small"
          onClick={handleClearFilters}
        >
          Clear Filters
        </Button>
      </div>

      {/* DataTable */}
      <DataTable instance={table}>
        <DataTable.Toolbar
          filterDefinitions={filterDefinitions}
          searchField="field_name"
          searchPlaceholder="Search logs..."
          savedViewsKey="field-access-log-views"
        />
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Field Access Log",
  section: MONITORING_SECTION,
  rank: 20,
})

const FieldAccessLogPageGated = () => (
  <ModuleGate resource="role" label="Field Access Log">
    <FieldAccessLogPage />
  </ModuleGate>
)

export default FieldAccessLogPageGated
