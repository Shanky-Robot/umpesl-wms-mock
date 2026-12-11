import { ModuleGate } from "../../../../components/permission-gate"
import {
  Container,
  Heading,
  Badge,
  Text,
  Input,
  Drawer,
  Label,
  Select,
  toast,
  Toaster,
  Button,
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
import { ArrowPath, PlusMini, Trash } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { unwrapRow } from "../../../../lib/unwrap-row"
import { APP_FEATURES } from "../../../../lib/app-features"

interface AdminUser {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
}

interface RoleAssignment {
  id: string
  user_id: string
  role_id: string
  role_name?: string
  custom_approval_limit: number | null
  department_override: string | null
  expires_at: string | null
}

interface UserRoleRow {
  id: string
  user_id: string
  display_name: string
  email: string
  role_names: string
  role_count: number
  roles: RoleAssignment[]
}

const columnHelper = createDataTableColumnHelper<UserRoleRow>()

const columns = [
  columnHelper.accessor("display_name", {
    header: "User",
    enableSorting: true,
    sortLabel: "User",
    sortAscLabel: "A-Z",
    sortDescLabel: "Z-A",
  }),
  columnHelper.accessor("email", {
    header: "Email",
    enableSorting: true,
    sortLabel: "Email",
  }),
  columnHelper.accessor("role_names", {
    header: "Roles",
    enableSorting: true,
    sortLabel: "Roles",
    cell: ({ row }) => {
      const data = row.original
      if (data.roles.length === 0) {
        return (
          <Text className="text-ui-fg-subtle text-xs">No roles assigned</Text>
        )
      }
      return (
        <div className="flex flex-wrap gap-1">
          {data.roles.map((r) => (
            <Link key={r.id} to={`/settings/access/roles/${r.role_id}`}>
              <Badge color="purple" size="small" className="cursor-pointer">
                {r.role_name}
              </Badge>
            </Link>
          ))}
        </div>
      )
    },
  }),
  columnHelper.accessor("role_count", {
    header: "Count",
    enableSorting: true,
    sortLabel: "Count",
    sortAscLabel: "Low-High",
    sortDescLabel: "High-Low",
    cell: ({ getValue }) => {
      const v = getValue()
      return (
        <Text className="text-ui-fg-subtle text-xs">
          {v === 0 ? "—" : `${v} role${v !== 1 ? "s" : ""}`}
        </Text>
      )
    },
  }),
]

const filterDefinitions: FilterDefinition[] = [
  {
    field: "display_name",
    label: "Name",
    type: "text",
    placeholder: "Filter by name...",
  },
  {
    field: "email",
    label: "Email",
    type: "text",
    placeholder: "Filter by email...",
  },
  {
    field: "role_count",
    label: "Roles Count",
    type: "number",
  },
]

const UserRolesPage = () => {
  const [allRows, setAllRows] = useState<UserRoleRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  const [showAssignDrawer, setShowAssignDrawer] = useState(false)
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null)
  const [availableRoles, setAvailableRoles] = useState<{ id: string; name: string; is_active: boolean }[]>([])
  const [selectedRoleId, setSelectedRoleId] = useState("")
  const [assignApprovalLimit, setAssignApprovalLimit] = useState("")
  const [assignDepartment, setAssignDepartment] = useState("")

  const fetchData = async () => {
    setLoading(true)
    try {
      const usersRes = await fetch("/admin/users")
      const usersData = await usersRes.json()
      const users: AdminUser[] = usersData.users || []

      const enriched: UserRoleRow[] = await Promise.all(
        users.map(async (user) => {
          let assignments: RoleAssignment[] = []
          try {
            const rolesRes = await fetch(`/admin/users/${user.id}/roles`)
            const rolesData = (await rolesRes.json()) as {
              roles?: Array<{
                id: string
                name?: string
                custom_approval_limit?: number | null
                department_override?: string | null
                expires_at?: string | null
              }>
            }
            assignments = (rolesData.roles || []).map((r) => ({
              id: r.id,
              user_id: user.id,
              role_id: r.id,
              role_name: r.name || r.id,
              custom_approval_limit: r.custom_approval_limit ?? null,
              department_override: r.department_override ?? null,
              expires_at: r.expires_at ?? null,
            }))
          } catch {
            // ignore
          }

          const displayName =
            [user.first_name, user.last_name].filter(Boolean).join(" ") ||
            user.email

          return {
            id: user.id,
            user_id: user.id,
            display_name: displayName,
            email: user.email,
            role_names: assignments.map((r) => r.role_name).join(", ") || "—",
            role_count: assignments.length,
            roles: assignments,
          }
        })
      )

      setAllRows(enriched)
    } catch (error) {
      console.error("Failed to fetch users:", error)
      toast.error("Failed to load users")
    } finally {
      setLoading(false)
    }
  }

  const fetchAvailableRoles = async () => {
    try {
      const res = await fetch("/admin/roles?limit=100&is_active=true")
      const data = await res.json()
      setAvailableRoles(data.roles || [])
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    fetchData()
    fetchAvailableRoles()
  }, [])

  const filteredRows = useMemo(() => {
    let result = [...allRows]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (r) =>
          r.display_name.toLowerCase().includes(term) ||
          r.email.toLowerCase().includes(term) ||
          r.role_names.toLowerCase().includes(term)
      )
    }

    for (const [field, value] of Object.entries(filtering)) {
      if (!value) continue
      result = result.filter((row) => {
        const cellVal = String(
          (row as unknown as Record<string, unknown>)[field] ?? ""
        ).toLowerCase()
        if (typeof value === "string") {
          return cellVal.includes(value.toLowerCase())
        }
        if (typeof value === "object" && "$eq" in value) {
          return cellVal === String(value.$eq).toLowerCase()
        }
        if (typeof value === "object" && "$gt" in value) {
          return Number(cellVal) > Number(value.$gt)
        }
        if (typeof value === "object" && "$lt" in value) {
          return Number(cellVal) < Number(value.$lt)
        }
        return true
      })
    }

    if (sorting) {
      const { id, desc } = sorting
      result.sort((a, b) => {
        const aVal = String(
          (a as unknown as Record<string, unknown>)[id] ?? ""
        )
        const bVal = String(
          (b as unknown as Record<string, unknown>)[id] ?? ""
        )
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
    columns,
    getRowId: (row) => row.id,
    rowCount: filteredRows.length,
    isLoading: loading,
    search: {
      state: search,
      onSearchChange: setSearch,
    },
    filtering: {
      state: filtering,
      onFilteringChange: setFiltering,
    },
    sorting: {
      state: sorting,
      onSortingChange: setSorting,
    },
    pagination: {
      state: pagination,
      onPaginationChange: setPagination,
    },
    onRowClick: (_event, row) => {
      // The callback receives TanStack's Row wrapper, not the row — see
      // `unwrapRow`. Reading `display_name` off the wrapper yields undefined,
      // so `.split(" ")` here threw rather than merely rendering blank.
      const user = unwrapRow(row)
      openAssignDrawer({
        id: user.user_id,
        email: user.email,
        first_name: user.display_name.split(" ")[0] || null,
        last_name: user.display_name.split(" ").slice(1).join(" ") || null,
      })
    },
  })

  const openAssignDrawer = useCallback((user: AdminUser) => {
    setSelectedUser(user)
    setSelectedRoleId("")
    setAssignApprovalLimit("")
    setAssignDepartment("")
    setShowAssignDrawer(true)
  }, [])

  const handleAssignRole = async () => {
    if (!selectedUser || !selectedRoleId) {
      toast.error("Please select a role")
      return
    }
    try {
      const response = await fetch(`/admin/roles/${selectedRoleId}/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: selectedUser.id,
          custom_approval_limit: assignApprovalLimit
            ? Number(assignApprovalLimit)
            : undefined,
          department_override: assignDepartment.trim() || undefined,
        }),
      })
      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to assign role")
        return
      }
      toast.success("Role assigned successfully")
      setShowAssignDrawer(false)
      fetchData()
    } catch {
      toast.error("Failed to assign role")
    }
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">User Roles</Heading>
          <Text className="text-ui-fg-subtle">
            View and manage role assignments for all users
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchData}>
            <ArrowPath />
          </IconButton>
          <Link to="/roles">
            <Button variant="secondary">Manage Roles</Button>
          </Link>
        </div>
      </div>

      <DataTable instance={table}>
        <DataTable.Toolbar
          filterDefinitions={filterDefinitions}
          searchField="display_name"
          searchPlaceholder="Search users..."
          savedViewsKey="user-roles-views"
        />
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>

      {/* Assign Role Drawer */}
      <Drawer open={showAssignDrawer} onOpenChange={setShowAssignDrawer}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>
              Assign Role to{" "}
              {selectedUser
                ? [selectedUser.first_name, selectedUser.last_name]
                    .filter(Boolean)
                    .join(" ") || selectedUser.email
                : "User"}
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="space-y-4">
            <div>
              <Label>User</Label>
              <Text className="mt-1">{selectedUser?.email}</Text>
            </div>
            <div>
              <Label>
                Role <span className="text-red-500">*</span>
              </Label>
              <Select
                value={selectedRoleId}
                onValueChange={setSelectedRoleId}
              >
                <Select.Trigger className="mt-2">
                  <Select.Value placeholder="Select a role" />
                </Select.Trigger>
                <Select.Content>
                  {availableRoles.map((role) => (
                    <Select.Item key={role.id} value={role.id}>
                      {role.name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            {APP_FEATURES.approvalLimits && (
            <div>
              <Label>Custom Approval Limit (INR)</Label>
              <Input
                className="mt-2"
                type="number"
                value={assignApprovalLimit}
                onChange={(e) => setAssignApprovalLimit(e.target.value)}
                placeholder="Override role's default limit"
                min="0"
              />
              <Text className="text-ui-fg-subtle mt-1 text-xs">
                Leave empty to use the role&apos;s default limit
              </Text>
            </div>
            )}
            <div>
              <Label>Department Override</Label>
              <Input
                className="mt-2"
                value={assignDepartment}
                onChange={(e) => setAssignDepartment(e.target.value)}
                placeholder="e.g., procurement, finance"
              />
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Button
              variant="secondary"
              onClick={() => setShowAssignDrawer(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleAssignRole}>Assign Role</Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

// NO `defineRouteConfig` — role assignment has been folded into the identity
// detail's "Roles & access" tab (settings/access/users/:id), so there's one
// place per person to grant/revoke roles. This route stays reachable by URL for
// deep links but no longer contributes a nav entry.
// (FEAT-CORTEX-UI-16072026-011 — finish Users/User-Roles merge.)

const UserRolesPageGated = () => (
  <ModuleGate resource="role" label="User Roles">
    <UserRolesPage />
  </ModuleGate>
)

export default UserRolesPageGated
