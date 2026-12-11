import { defineRouteConfig } from "@medusajs/admin-sdk"
import { AUTH_IDENTITY_SECTION } from "../constants"
import { ModuleGate } from "../../../../components/permission-gate"
import {
  Container,
  Heading,
  Text,
  Badge,
  Button,
  DropdownMenu,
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
import type { FilterDefinition } from "../../../../types/data-grid.types"
import {
  LockClosedSolid,
  PlusMini,
  EllipsisHorizontal,
  SquareTwoStack,
  Trash,
  PencilSquare,
  ArrowDownTray,
} from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"

import { exportAllToCsv } from "../../../../components/data-grid"
import type { CsvColumnDef } from "../../../../components/data-grid"
import { APP_FEATURES } from "../../../../lib/app-features"

// ── Types ────────────────────────────────────────────────────────────────────

interface Role {
  id: string
  name: string
  description: string | null
  is_system_role: boolean
  is_active: boolean
  approval_limit: number
  seniority_level: string
  can_approve_cross_department: boolean
  can_approve_high_risk: boolean
  created_at: string
  user_count: number
}

// ── Constants ────────────────────────────────────────────────────────────────

const SENIORITY_LABELS: Record<string, string> = {
  junior: "Junior",
  mid: "Mid-Level",
  senior: "Senior",
  lead: "Lead",
  manager: "Manager",
  director: "Director",
}

const SENIORITY_COLORS: Record<
  string,
  "grey" | "blue" | "green" | "orange" | "purple" | "red"
> = {
  junior: "grey",
  mid: "blue",
  senior: "green",
  lead: "orange",
  manager: "purple",
  director: "red",
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const formatCurrencyINR = (value: number | null | undefined): string => {
  if (value == null) return "—"
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value)
}

// ── Column Definitions ───────────────────────────────────────────────────────

const columnHelper = createDataTableColumnHelper<Role>()

const columns = [
  columnHelper.accessor("name", {
    header: "Name",
    enableSorting: true,
    sortLabel: "Name",
    sortAscLabel: "A-Z",
    sortDescLabel: "Z-A",
    cell: ({ row }) => {
      const role = row.original
      return (
        <div className="flex flex-col justify-center py-1 overflow-hidden">
          <div className="flex items-center gap-2">
            <Text className="font-medium">{role.name}</Text>
            {role.is_system_role && (
              <Badge color="blue" size="small">
                System
              </Badge>
            )}
          </div>
          {role.description && (
            <Text className="text-ui-fg-subtle text-xs truncate">
              {role.description}
            </Text>
          )}
        </div>
      )
    },
  }),
  columnHelper.accessor("seniority_level", {
    header: "Seniority",
    enableSorting: true,
    sortLabel: "Seniority",
    cell: ({ getValue }) => {
      const v = getValue()
      const color = SENIORITY_COLORS[v] || "grey"
      const label = SENIORITY_LABELS[v] || v || "—"
      return <Badge color={color} size="small">{label}</Badge>
    },
  }),
  // Hidden while approvals are redesigned (APP_FEATURES.approvalLimits).
  ...(APP_FEATURES.approvalLimits
    ? [
        columnHelper.accessor("approval_limit", {
          header: "Approval Limit",
          enableSorting: true,
          sortLabel: "Approval Limit",
          sortAscLabel: "Low-High",
          sortDescLabel: "High-Low",
          cell: ({ getValue }) => (
            <Text className="text-right">{formatCurrencyINR(getValue())}</Text>
          ),
        }),
      ]
    : []),
  columnHelper.accessor("user_count", {
    header: "Users",
    enableSorting: false,
    cell: ({ getValue }) => (
      <Text className="text-right">{getValue() ?? 0}</Text>
    ),
  }),
  columnHelper.accessor("is_active", {
    header: "Status",
    enableSorting: true,
    sortLabel: "Status",
    cell: ({ getValue }) =>
      getValue() ? (
        <Badge color="green" size="small">Active</Badge>
      ) : (
        <Badge color="grey" size="small">Inactive</Badge>
      ),
  }),
]

// ── Filter Definitions ───────────────────────────────────────────────────────

const FILTER_DEFINITIONS: FilterDefinition[] = [
  { field: "name", label: "Name", type: "text", placeholder: "Filter by name..." },
  {
    field: "seniority_level",
    label: "Seniority",
    type: "select",
    options: [
      { label: "Junior", value: "junior" },
      { label: "Mid-Level", value: "mid" },
      { label: "Senior", value: "senior" },
      { label: "Lead", value: "lead" },
      { label: "Manager", value: "manager" },
      { label: "Director", value: "director" },
    ],
  },
  {
    field: "is_active",
    label: "Status",
    type: "select",
    options: [
      { label: "Active", value: "true" },
      { label: "Inactive", value: "false" },
    ],
  },
  ...(APP_FEATURES.approvalLimits
    ? [{ field: "approval_limit", label: "Approval Limit", type: "number" as const }]
    : []),
]

// ── CSV Column Definitions ───────────────────────────────────────────────────

const CSV_COLUMNS: CsvColumnDef<Role>[] = [
  { header: "Name", field: "name" },
  { header: "Description", field: "description" },
  {
    header: "Seniority",
    field: "seniority_level",
    format: (v) => SENIORITY_LABELS[String(v)] || String(v ?? ""),
  },
  ...(APP_FEATURES.approvalLimits
    ? [{ header: "Approval Limit", field: "approval_limit" as const }]
    : []),
  { header: "Users", field: "user_count" },
  {
    header: "Status",
    field: "is_active",
    format: (v) => (v ? "Active" : "Inactive"),
  },
  {
    header: "System Role",
    field: "is_system_role",
    format: (v) => (v ? "Yes" : "No"),
  },
]

// ── Page Component ───────────────────────────────────────────────────────────

const RolesPage = () => {
  const navigate = useNavigate()

  const [allRows, setAllRows] = useState<Role[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  // DataTable state
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>({
    id: "name",
    desc: false,
  })
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  const fetchRoles = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch("/admin/roles?limit=500", {
        credentials: "include",
      })
      const data = await response.json()
      if (!response.ok) {
        setError(data.message || `Error ${response.status}`)
        setAllRows([])
        return
      }
      setAllRows(data.data || data.roles || [])
    } catch (err) {
      console.error("Failed to fetch roles:", err)
      setError("Failed to load roles. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchRoles()
  }, [fetchRoles])

  // ── Actions ──────────────────────────────────────────────────────────────

  const handleExport = useCallback(() => {
    setExporting(true)
    exportAllToCsv({
      endpoint: "/admin/roles",
      columns: CSV_COLUMNS,
      filename: `roles-${new Date().toISOString().slice(0, 10)}.csv`,
      // This page exports the full role list rather than the current view, so
      // it deliberately applies no sort or filter.
      sortModel: [],
      filterModel: {},
    }).finally(() => setExporting(false))
  }, [])

  const handleDuplicate = async (role: Role) => {
    try {
      const response = await fetch(`/admin/roles/${role.id}/duplicate`, {
        method: "POST",
        credentials: "include",
      })
      if (!response.ok) {
        const res = await response.json()
        alert(res.message || "Failed to duplicate role")
        return
      }
      fetchRoles()
    } catch {
      alert("Failed to duplicate role")
    }
  }

  const handleDelete = async (role: Role) => {
    if (role.is_system_role) {
      alert("Cannot delete system roles")
      return
    }
    if (!confirm(`Are you sure you want to delete "${role.name}"?`)) return

    try {
      const response = await fetch(`/admin/roles/${role.id}`, {
        method: "DELETE",
        credentials: "include",
      })
      if (!response.ok) {
        const res = await response.json()
        alert(res.message || "Failed to delete role")
        return
      }
      fetchRoles()
    } catch {
      alert("Failed to delete role")
    }
  }

  // ── Actions column (display) ────────────────────────────────────────────

  const allColumns = useMemo(
    () => [
      ...columns,
      columnHelper.display({
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const role = row.original
          return (
            <DropdownMenu>
              <DropdownMenu.Trigger asChild>
                <IconButton
                  variant="transparent"
                  size="small"
                  onClick={(e) => e.stopPropagation()}
                >
                  <EllipsisHorizontal />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content>
                <DropdownMenu.Item
                  onClick={(e) => {
                    e.stopPropagation()
                    navigate(`/settings/access/roles/${role.id}`)
                  }}
                >
                  <PencilSquare className="mr-2" />
                  View / Edit
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onClick={(e) => {
                    e.stopPropagation()
                    handleDuplicate(role)
                  }}
                >
                  <SquareTwoStack className="mr-2" />
                  Duplicate
                </DropdownMenu.Item>
                {!role.is_system_role && (
                  <>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDelete(role)
                      }}
                    >
                      <Trash className="mr-2" />
                      Delete
                    </DropdownMenu.Item>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu>
          )
        },
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate]
  )

  // ── Client-side filter/sort/paginate ─────────────────────────────────────

  const filteredRows = useMemo(() => {
    let result = [...allRows]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (r) =>
          r.name.toLowerCase().includes(term) ||
          (r.description ?? "").toLowerCase().includes(term) ||
          (r.seniority_level ?? "").toLowerCase().includes(term)
      )
    }

    for (const [field, value] of Object.entries(filtering)) {
      if (value == null || value === "") continue
      result = result.filter((row) => {
        const raw = (row as unknown as Record<string, unknown>)[field]
        const cellVal = String(raw ?? "").toLowerCase()

        if (typeof value === "string") {
          // Special-case boolean for is_active select
          if (field === "is_active") {
            return String(!!raw) === value.toLowerCase()
          }
          return cellVal.includes(value.toLowerCase())
        }
        if (Array.isArray(value)) {
          return value.some((v) => cellVal.includes(String(v).toLowerCase()))
        }
        if (value && typeof value === "object") {
          if ("$eq" in value) return cellVal === String((value as { $eq: unknown }).$eq).toLowerCase()
          if ("$gt" in value) return Number(cellVal) > Number((value as { $gt: unknown }).$gt)
          if ("$lt" in value) return Number(cellVal) < Number((value as { $lt: unknown }).$lt)
        }
        return true
      })
    }

    if (sorting) {
      const { id, desc } = sorting
      result.sort((a, b) => {
        const aRaw = (a as unknown as Record<string, unknown>)[id]
        const bRaw = (b as unknown as Record<string, unknown>)[id]
        // numeric sort if both numeric
        if (typeof aRaw === "number" && typeof bRaw === "number") {
          const cmp = aRaw - bRaw
          return desc ? -cmp : cmp
        }
        const aVal = String(aRaw ?? "")
        const bVal = String(bRaw ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }

    return result
  }, [allRows, search, filtering, sorting])

  const pagedRows = useMemo(
    () =>
      filteredRows.slice(
        pagination.pageIndex * pagination.pageSize,
        (pagination.pageIndex + 1) * pagination.pageSize
      ),
    [filteredRows, pagination]
  )

  const table = useDataTable({
    data: pagedRows,
    columns: allColumns,
    getRowId: (row) => row.id,
    rowCount: filteredRows.length,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => {
      navigate(`/settings/access/roles/${row.id}`)
    },
  })

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <Container className="divide-y p-0">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Roles & Permissions</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Manage custom roles and their permissions
          </Text>
        </div>
        <Link to="/settings/access/roles/create">
          <Button variant="primary">
            <PlusMini />
            Create Role
          </Button>
        </Link>
      </div>

      {error ? (
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Text className="text-ui-fg-error mb-2">{error}</Text>
          <Button variant="secondary" onClick={fetchRoles}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={FILTER_DEFINITIONS}
            searchField="name"
            searchPlaceholder="Search roles..."
            savedViewsKey="roles-grid-views"
            toolbarActions={
              <Button
                variant="secondary"
                size="small"
                disabled={exporting}
                onClick={handleExport}
              >
                <ArrowDownTray />
                {exporting ? "Exporting..." : "Export CSV"}
              </Button>
            }
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Roles",
  icon: LockClosedSolid,
  section: AUTH_IDENTITY_SECTION,
  rank: 100,
})

const RolesPageGated = () => (
  <ModuleGate resource="role" label="Roles">
    <RolesPage />
  </ModuleGate>
)

export default RolesPageGated
