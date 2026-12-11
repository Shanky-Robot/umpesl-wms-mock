import { useEffect, useState, useMemo, useCallback } from "react"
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

interface AuditLog {
  id: string
  user_id: string
  roles: string[]
  department: string | null
  audit_type: "permission_check" | "data_change"
  action: string
  entity_type: string
  entity_id: string | null
  decision: "ALLOW" | "DENY" | null
  denial_reason: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  changes: Record<string, unknown> | null
  ip_address: string | null
  request_path: string | null
  request_method: string | null
  created_at: string
}

interface AuditSummary {
  total: number
  data_changes: number
  entity_types: string[]
  unique_actors: number
}

const DEFAULT_PAGE_SIZE = 10

const columnHelper = createDataTableColumnHelper<AuditLog>()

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
  columnHelper.accessor("audit_type", {
    header: "Type",
    enableSorting: true,
    sortLabel: "Type",
    cell: ({ getValue }) => (
      <Badge
        color={getValue() === "permission_check" ? "purple" : "blue"}
        size="small"
      >
        {getValue() === "permission_check" ? "Permission" : "Data Change"}
      </Badge>
    ),
  }),
  columnHelper.accessor("user_id", {
    header: "User",
    enableSorting: true,
    sortLabel: "User",
    cell: ({ row }) => (
      <div>
        <Text className="text-sm font-medium">
          {row.original.user_id.slice(0, 12)}...
        </Text>
        {row.original.department && (
          <Text className="text-ui-fg-subtle text-xs">
            {row.original.department}
          </Text>
        )}
      </div>
    ),
  }),
  columnHelper.accessor("entity_type", {
    header: "Entity",
    enableSorting: true,
    sortLabel: "Entity",
    cell: ({ row }) => (
      <div>
        <Text className="text-sm">{row.original.entity_type}</Text>
        {row.original.entity_id && (
          <Text className="text-ui-fg-subtle text-xs">
            {row.original.entity_id.slice(0, 12)}...
          </Text>
        )}
      </div>
    ),
  }),
  columnHelper.accessor("action", {
    header: "Action",
    enableSorting: true,
    sortLabel: "Action",
    cell: ({ getValue }) => (
      <Badge color="grey" size="small">
        {getValue()}
      </Badge>
    ),
  }),
  columnHelper.display({
    id: "decision_details",
    header: "Decision / Details",
    cell: ({ row }) => {
      const log = row.original
      if (log.audit_type === "permission_check") {
        return (
          <div>
            <Badge
              color={log.decision === "ALLOW" ? "green" : "red"}
              size="small"
            >
              {log.decision}
            </Badge>
            {log.denial_reason && (
              <Text className="text-ui-fg-subtle mt-1 max-w-[200px] truncate text-xs">
                {log.denial_reason}
              </Text>
            )}
          </div>
        )
      }
      return (
        <Text className="text-ui-fg-subtle text-xs">
          {log.changes
            ? `${Object.keys(log.changes).length} field(s) changed`
            : log.action === "delete" ? "Deleted" : "Created"}
        </Text>
      )
    },
  }),
]

const filterDefinitions: FilterDefinition[] = [
  {
    field: "audit_type",
    label: "Type",
    type: "select",
    options: [
      { label: "Permission Check", value: "permission_check" },
      { label: "Data Change", value: "data_change" },
    ],
  },
  {
    field: "entity_type",
    label: "Entity Type",
    type: "text",
    placeholder: "Filter by entity type...",
  },
  {
    field: "action",
    label: "Action",
    type: "text",
    placeholder: "Filter by action...",
  },
  {
    field: "user_id",
    label: "User",
    type: "text",
    placeholder: "Filter by user ID...",
  },
  {
    field: "created_at",
    label: "Timestamp",
    type: "date",
  },
]

const AuditTrailPage = () => {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)

  // Summary
  const [summary, setSummary] = useState<AuditSummary | null>(null)

  // Server-side filters (these are sent to the API)
  const [auditTypeFilter, setAuditTypeFilter] = useState("__all__")
  const [decisionFilter, setDecisionFilter] = useState("__all__")
  const [resourceFilter, setResourceFilter] = useState("__all__")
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

  const fetchSummary = async () => {
    try {
      const response = await fetch("/admin/audit/summary")
      const data = await response.json()
      setSummary(data.summary)
    } catch {
      // ignore
    }
  }

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      params.set("limit", String(pagination.pageSize))
      params.set("offset", String(offset))
      if (auditTypeFilter && auditTypeFilter !== "__all__") params.set("audit_type", auditTypeFilter)
      if (decisionFilter && decisionFilter !== "__all__") params.set("decision", decisionFilter)
      if (resourceFilter && resourceFilter !== "__all__") params.set("entity_type", resourceFilter)
      if (dateFrom) params.set("from", dateFrom)
      if (dateTo) params.set("to", dateTo)

      const response = await fetch(`/admin/audit?${params}`)
      const data = await response.json()
      setLogs(data.logs || [])
      setCount(data.count || 0)
    } catch {
      toast.error("Failed to load audit logs")
    } finally {
      setLoading(false)
    }
  }, [offset, pagination.pageSize, auditTypeFilter, decisionFilter, resourceFilter, dateFrom, dateTo])

  useEffect(() => {
    fetchSummary()
  }, [])

  useEffect(() => {
    fetchLogs()
  }, [fetchLogs])

  const handleFilter = () => {
    setOffset(0)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
    fetchLogs()
  }

  const handleClearFilters = () => {
    setAuditTypeFilter("__all__")
    setDecisionFilter("__all__")
    setResourceFilter("__all__")
    setDateFrom("")
    setDateTo("")
    setOffset(0)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  const handleExport = async (format: "json" | "csv") => {
    try {
      const params = new URLSearchParams()
      params.set("format", format)
      params.set("limit", "10000")
      if (auditTypeFilter && auditTypeFilter !== "__all__") params.set("audit_type", auditTypeFilter)
      if (decisionFilter && decisionFilter !== "__all__") params.set("decision", decisionFilter)
      if (resourceFilter && resourceFilter !== "__all__") params.set("entity_type", resourceFilter)
      if (dateFrom) params.set("from", dateFrom)
      if (dateTo) params.set("to", dateTo)

      const response = await fetch(`/admin/audit/export?${params}`)

      if (format === "csv") {
        const text = await response.text()
        const blob = new Blob([text], { type: "text/csv" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `audit-trail-${new Date().toISOString().slice(0, 10)}.csv`
        a.click()
        URL.revokeObjectURL(url)
      } else {
        const data = await response.json()
        const blob = new Blob([JSON.stringify(data, null, 2)], {
          type: "application/json",
        })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `audit-trail-${new Date().toISOString().slice(0, 10)}.json`
        a.click()
        URL.revokeObjectURL(url)
      }

      toast.success(`Exported as ${format.toUpperCase()}`)
    } catch {
      toast.error("Export failed")
    }
  }

  // Client-side search/sort/filter on top of server-fetched data
  const processedLogs = useMemo(() => {
    let result = [...logs]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (log) =>
          log.user_id.toLowerCase().includes(term) ||
          log.entity_type.toLowerCase().includes(term) ||
          log.action.toLowerCase().includes(term) ||
          (log.entity_id && log.entity_id.toLowerCase().includes(term)) ||
          (log.department && log.department.toLowerCase().includes(term))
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

  // Sync DataTable pagination back to server offset
  useEffect(() => {
    setOffset(pagination.pageIndex * pagination.pageSize)
  }, [pagination.pageIndex, pagination.pageSize])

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
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Audit Trail</Heading>
          <Text className="text-ui-fg-subtle">
            Review permission checks, authorization decisions, and data changes
          </Text>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="small"
            onClick={() => handleExport("csv")}
          >
            Export CSV
          </Button>
          <Button
            variant="secondary"
            size="small"
            onClick={() => handleExport("json")}
          >
            Export JSON
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 gap-4 px-6 py-4 md:grid-cols-3">
          <div className="rounded-lg border p-4">
            <Text className="text-ui-fg-subtle text-xs">Total Actions</Text>
            <Text className="text-2xl font-semibold">
              {summary.total.toLocaleString()}
            </Text>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950 p-4">
            <Text className="text-xs text-blue-700 dark:text-blue-400">Data Changes</Text>
            <Text className="text-2xl font-semibold text-blue-700 dark:text-blue-400">
              {summary.data_changes.toLocaleString()}
            </Text>
          </div>
          <div className="rounded-lg border p-4">
            <Text className="text-ui-fg-subtle text-xs">Entity Types</Text>
            <Text className="text-2xl font-semibold">
              {summary.entity_types.length}
            </Text>
            <Text className="text-ui-fg-subtle text-xs">
              {summary.unique_actors} unique users
            </Text>
          </div>
        </div>
      )}

      {/* Server-side Filters */}
      <div className="flex flex-wrap items-end gap-3 px-6 py-4">
        <div>
          <Label className="text-xs">Type</Label>
          <Select value={auditTypeFilter} onValueChange={setAuditTypeFilter}>
            <Select.Trigger className="mt-1 w-[160px]">
              <Select.Value placeholder="All" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="__all__">All</Select.Item>
              <Select.Item value="permission_check">Permission Checks</Select.Item>
              <Select.Item value="data_change">Data Changes</Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Decision</Label>
          <Select value={decisionFilter} onValueChange={setDecisionFilter}>
            <Select.Trigger className="mt-1 w-[130px]">
              <Select.Value placeholder="All" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="__all__">All</Select.Item>
              <Select.Item value="ALLOW">Allowed</Select.Item>
              <Select.Item value="DENY">Denied</Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Entity Type</Label>
          <Select value={resourceFilter} onValueChange={setResourceFilter}>
            <Select.Trigger className="mt-1 w-[160px]">
              <Select.Value placeholder="All" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="__all__">All</Select.Item>
              <Select.Item value="purchase_order">Purchase Orders</Select.Item>
              <Select.Item value="vendor">Vendors</Select.Item>
              <Select.Item value="contract">Contracts</Select.Item>
              <Select.Item value="role">Roles</Select.Item>
              <Select.Item value="invitation">Invitations</Select.Item>
              <Select.Item value="saved_view">Saved Views</Select.Item>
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
        <Button variant="secondary" size="small" onClick={handleFilter}>
          Apply
        </Button>
        <Button
          variant="transparent"
          size="small"
          onClick={handleClearFilters}
        >
          Clear
        </Button>
      </div>

      {/* DataTable */}
      <DataTable instance={table}>
        <DataTable.Toolbar
          filterDefinitions={filterDefinitions}
          searchField="user_id"
          searchPlaceholder="Search logs..."
          savedViewsKey="audit-trail-views"
        />
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Audit Trail",
  section: MONITORING_SECTION,
  rank: 10,
})

const AuditTrailPageGated = () => (
  <ModuleGate resource="role" label="Audit Trail">
    <AuditTrailPage />
  </ModuleGate>
)

export default AuditTrailPageGated
