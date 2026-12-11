import {
  Container,
  Heading,
  Button,
  Text,
  Input,
  Textarea,
  Label,
  Select,
  Switch,
  Badge,
  Tabs,
  Drawer,
  toast,
  Toaster,
  IconButton,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
} from "@medusajs/ui"
import type {
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import { ArrowLeft, PlusMini, Trash, ArrowPath } from "@medusajs/icons"
import { useEffect, useState, useCallback, useMemo } from "react"
import { Link, useParams, useNavigate } from "react-router-dom"
import {
  PermissionMatrix,
  type ActionConditionsMap,
} from "../../../../../components/permission-matrix"
import { ApprovalLimitIndicator } from "../../../../../components/approval-limit-indicator"
import { APP_FEATURES } from "../../../../../lib/app-features"
import { RoleSummary } from "../../../../../components/role-summary"
import { UserTypeahead } from "../../../../../components/user-typeahead"
import {
  fetchUserOptions,
  resolveUserLabel,
} from "../../../../../lib/fetch-user-options"

interface RoleDetail {
  id: string
  name: string
  description: string | null
  is_system_role: boolean
  is_active: boolean
  approval_limit: number
  seniority_level: string
  can_approve_cross_department: boolean
  can_approve_high_risk: boolean
  user_count: number
  permissions: Array<{
    id: string
    resource: string
    action: string
    conditions: Record<string, unknown>
  }>
}

interface UserAssignment {
  id: string
  user_id: string
  role_id: string
  custom_approval_limit: number | null
  department_override: string | null
  assigned_by: string | null
  expires_at: string | null
  created_at: string
}

interface ApprovalPerm {
  id: string
  module: string
  entity_type: string
  approval_limit: number
  can_approve_cross_department: boolean
  can_approve_high_risk: boolean
  conditions: Record<string, unknown>
  is_active: boolean
  expires_at: string | null
}

interface FieldPerm {
  field_definition_id: string
  module: string
  field_name: string
  display_name: string
  category: string | null
  sensitivity: string
  default_permission: string
  permission: string | null
  effective_permission: string
}

// Users table columns
const userColumnHelper = createDataTableColumnHelper<UserAssignment>()
const userColumns = [
  userColumnHelper.accessor("user_id", {
    header: "User ID",
    enableSorting: true,
    sortLabel: "User ID",
    cell: ({ getValue }) => <Text className="font-medium">{getValue()}</Text>,
  }),
  // Hidden while approvals are redesigned (APP_FEATURES.approvalLimits).
  ...(APP_FEATURES.approvalLimits
    ? [
        userColumnHelper.accessor("custom_approval_limit", {
          header: "Custom Approval Limit",
          enableSorting: true,
          sortLabel: "Approval Limit",
          cell: ({ getValue }) => {
            const v = getValue()
            return v ? `\u20B9${Number(v).toLocaleString("en-IN")}` : "-"
          },
        }),
      ]
    : []),
  userColumnHelper.accessor("department_override", {
    header: "Department Override",
    enableSorting: true,
    sortLabel: "Department",
    cell: ({ getValue }) => getValue() || "-",
  }),
  userColumnHelper.accessor("assigned_by", {
    header: "Assigned By",
    cell: ({ getValue }) => (
      <Text className="text-ui-fg-subtle">{getValue() || "-"}</Text>
    ),
  }),
  userColumnHelper.accessor("expires_at", {
    header: "Expires",
    enableSorting: true,
    sortLabel: "Expires",
    cell: ({ getValue }) => {
      const v = getValue()
      return v ? new Date(v).toLocaleDateString() : "Never"
    },
  }),
]

// Field permissions table columns
const fieldPermColumnHelper = createDataTableColumnHelper<FieldPerm>()

const PERM_COLORS: Record<string, "grey" | "red" | "orange" | "blue" | "green" | "purple"> = {
  hidden: "red",
  masked: "orange",
  view: "blue",
  edit: "green",
  full: "purple",
}
const SENS_COLORS: Record<string, "grey" | "blue" | "orange" | "red" | "purple"> = {
  public: "grey",
  internal: "blue",
  confidential: "orange",
  restricted: "red",
  secret: "purple",
}

const RoleDetailPage = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [role, setRole] = useState<RoleDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Editable fields
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [seniorityLevel, setSeniorityLevel] = useState("junior")
  const [approvalLimit, setApprovalLimit] = useState(0)
  const [crossDept, setCrossDept] = useState(false)
  const [highRisk, setHighRisk] = useState(false)
  const [isActive, setIsActive] = useState(true)

  // Permission matrix
  const [permissions, setPermissions] = useState<
    Record<string, Record<string, boolean>>
  >({})
  const [conditions, setConditions] = useState<ActionConditionsMap>({})

  // Users tab
  const [users, setUsers] = useState<UserAssignment[]>([])
  const [usersLoading, setUsersLoading] = useState(false)
  const [showAssignDrawer, setShowAssignDrawer] = useState(false)
  const [assignUserId, setAssignUserId] = useState("")
  const [assignApprovalLimit, setAssignApprovalLimit] = useState("")
  const [assignDepartment, setAssignDepartment] = useState("")

  // Users DataTable state
  const [userSorting, setUserSorting] = useState<DataTableSortingState | null>(null)
  const [userPagination, setUserPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  // Field Permissions tab
  const [fieldPermsModule, setFieldPermsModule] = useState("purchase_order")
  const [fieldPermissions, setFieldPermissions] = useState<FieldPerm[]>([])
  const [fieldPermsLoading, setFieldPermsLoading] = useState(false)
  const [fieldPermsSaving, setFieldPermsSaving] = useState(false)

  // Field Permissions DataTable state
  const [fieldPermSorting, setFieldPermSorting] = useState<DataTableSortingState | null>(null)
  const [fieldPermPagination, setFieldPermPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })

  // Approval Permissions tab
  const [approvalPerms, setApprovalPerms] = useState<ApprovalPerm[]>([])
  const [approvalPermsLoading, setApprovalPermsLoading] = useState(false)
  const [approvalPermsSaving, setApprovalPermsSaving] = useState(false)
  const [showAddApprovalPerm, setShowAddApprovalPerm] = useState(false)
  const [newApprovalPerm, setNewApprovalPerm] = useState({
    module: "",
    entity_type: "",
    approval_limit: 0,
    can_approve_cross_department: false,
    can_approve_high_risk: false,
    conditions_raw: "{}",
  })

  // Approval Permissions DataTable state
  const [approvalSorting, setApprovalSorting] = useState<DataTableSortingState | null>(null)
  const [approvalPagination, setApprovalPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  const fetchRole = async () => {
    setLoading(true)
    try {
      const response = await fetch(`/admin/roles/${id}`)
      if (!response.ok) {
        toast.error("Role not found")
        navigate("/settings/access/roles")
        return
      }

      const data = await response.json()
      const r = data.role as RoleDetail
      setRole(r)

      setName(r.name)
      setDescription(r.description || "")
      setSeniorityLevel(r.seniority_level)
      setApprovalLimit(Number(r.approval_limit) || 0)
      setCrossDept(r.can_approve_cross_department)
      setHighRisk(r.can_approve_high_risk)
      setIsActive(r.is_active)

      const permMap: Record<string, Record<string, boolean>> = {}
      const condMap: ActionConditionsMap = {}
      for (const p of r.permissions) {
        if (!permMap[p.resource]) permMap[p.resource] = {}
        permMap[p.resource][p.action] = true
        if (p.conditions && Object.keys(p.conditions).length > 0) {
          if (!condMap[p.resource]) condMap[p.resource] = {}
          condMap[p.resource][p.action] = { ...p.conditions }
        }
      }
      setPermissions(permMap)
      setConditions(condMap)
    } catch {
      toast.error("Failed to load role")
    } finally {
      setLoading(false)
    }
  }

  const fetchUsers = async () => {
    setUsersLoading(true)
    try {
      const response = await fetch(`/admin/roles/${id}/users`)
      const data = await response.json()
      setUsers(data.users || [])
    } catch {
      // ignore
    } finally {
      setUsersLoading(false)
    }
  }

  const fetchFieldPermissions = useCallback(async () => {
    setFieldPermsLoading(true)
    try {
      const response = await fetch(
        `/admin/roles/${id}/field-permissions?module=${encodeURIComponent(fieldPermsModule)}`,
      )
      const data = await response.json()
      setFieldPermissions(data.permissions || [])
    } catch {
      setFieldPermissions([])
    } finally {
      setFieldPermsLoading(false)
    }
  }, [id, fieldPermsModule])

  const handleFieldPermissionChange = (
    fieldDefId: string,
    newPermission: string | null,
  ) => {
    setFieldPermissions((prev) =>
      prev.map((fp) =>
        fp.field_definition_id === fieldDefId
          ? {
              ...fp,
              permission: newPermission,
              effective_permission: newPermission || fp.default_permission,
            }
          : fp,
      ),
    )
  }

  const handleSaveFieldPermissions = async () => {
    setFieldPermsSaving(true)
    try {
      const permsToSave = fieldPermissions
        .filter((fp) => fp.permission !== null)
        .map((fp) => ({
          field_definition_id: fp.field_definition_id,
          permission: fp.permission!,
        }))

      const response = await fetch(`/admin/roles/${id}/field-permissions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module: fieldPermsModule,
          permissions: permsToSave,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to save field permissions")
        return
      }

      toast.success("Field permissions saved")
      fetchFieldPermissions()
    } catch {
      toast.error("Failed to save field permissions")
    } finally {
      setFieldPermsSaving(false)
    }
  }

  const fetchApprovalPermissions = async () => {
    setApprovalPermsLoading(true)
    try {
      const response = await fetch(`/admin/roles/${id}/approval-permissions`)
      const data = (await response.json()) as {
        permissions?: Array<Omit<ApprovalPerm, "approval_limit"> & { approval_limit: unknown }>
      }
      setApprovalPerms(
        (data.permissions || []).map((p) => ({
          ...p,
          approval_limit: Number(p.approval_limit) || 0,
        })),
      )
    } catch {
      setApprovalPerms([])
    } finally {
      setApprovalPermsLoading(false)
    }
  }

  const handleSaveApprovalPermissions = async () => {
    setApprovalPermsSaving(true)
    try {
      const response = await fetch(`/admin/roles/${id}/approval-permissions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: approvalPerms }),
      })
      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to save approval permissions")
        return
      }
      toast.success("Approval permissions saved")
      fetchApprovalPermissions()
    } catch {
      toast.error("Failed to save approval permissions")
    } finally {
      setApprovalPermsSaving(false)
    }
  }

  const handleAddApprovalPerm = () => {
    if (!newApprovalPerm.module.trim() || !newApprovalPerm.entity_type.trim()) {
      toast.error("Module and entity type are required")
      return
    }
    let parsedConditions: Record<string, unknown> = {}
    try {
      parsedConditions = JSON.parse(newApprovalPerm.conditions_raw || "{}")
    } catch {
      toast.error("Conditions must be valid JSON")
      return
    }
    setApprovalPerms((prev) => [
      ...prev,
      {
        id: `new-${Date.now()}`,
        module: newApprovalPerm.module.trim(),
        entity_type: newApprovalPerm.entity_type.trim(),
        approval_limit: newApprovalPerm.approval_limit,
        can_approve_cross_department: newApprovalPerm.can_approve_cross_department,
        can_approve_high_risk: newApprovalPerm.can_approve_high_risk,
        conditions: parsedConditions,
        is_active: true,
        expires_at: null,
      },
    ])
    setNewApprovalPerm({
      module: "",
      entity_type: "",
      approval_limit: 0,
      can_approve_cross_department: false,
      can_approve_high_risk: false,
      conditions_raw: "{}",
    })
    setShowAddApprovalPerm(false)
  }

  const handleRemoveApprovalPerm = (idx: number) => {
    setApprovalPerms((prev) => prev.filter((_, i) => i !== idx))
  }

  useEffect(() => {
    fetchRole()
    fetchUsers()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (id) fetchFieldPermissions()
  }, [id, fieldPermsModule, fetchFieldPermissions])

  useEffect(() => {
    if (id) fetchApprovalPermissions()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const handlePermissionsChange = (
    newPerms: Record<string, Record<string, boolean>>,
    newConditions: ActionConditionsMap,
  ) => {
    setPermissions(newPerms)
    setConditions(newConditions)
  }

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Role name is required")
      return
    }

    setSaving(true)
    try {
      const permissionList: Array<{
        resource: string
        action: string
        conditions?: Record<string, unknown>
      }> = []
      for (const [resource, actions] of Object.entries(permissions)) {
        for (const [action, enabled] of Object.entries(actions)) {
          if (enabled) {
            const actionConds = conditions[resource]?.[action]
            const permConditions: Record<string, unknown> = {}
            if (actionConds) {
              for (const [key, value] of Object.entries(actionConds)) {
                if (value !== undefined && value !== null && value !== "") {
                  permConditions[key] = value
                }
              }
            }
            permissionList.push({
              resource,
              action,
              conditions:
                Object.keys(permConditions).length > 0
                  ? permConditions
                  : undefined,
            })
          }
        }
      }

      const response = await fetch(`/admin/roles/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          seniority_level: seniorityLevel,
          approval_limit: approvalLimit,
          can_approve_cross_department: crossDept,
          can_approve_high_risk: highRisk,
          is_active: isActive,
          permissions: permissionList,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to update role")
        return
      }

      toast.success("Role updated successfully")
      fetchRole()
    } catch {
      toast.error("Failed to update role")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (
      !confirm(
        "Are you sure you want to delete this role? This action cannot be undone.",
      )
    ) {
      return
    }

    setDeleting(true)
    try {
      const response = await fetch(`/admin/roles/${id}`, {
        method: "DELETE",
      })

      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to delete role")
        return
      }

      toast.success("Role deleted")
      navigate("/settings/access/roles")
    } catch {
      toast.error("Failed to delete role")
    } finally {
      setDeleting(false)
    }
  }

  const handleAssignUser = async () => {
    if (!assignUserId.trim()) {
      toast.error("User ID is required")
      return
    }

    try {
      const response = await fetch(`/admin/roles/${id}/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: assignUserId.trim(),
          custom_approval_limit: assignApprovalLimit
            ? Number(assignApprovalLimit)
            : undefined,
          department_override: assignDepartment.trim() || undefined,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to assign user")
        return
      }

      toast.success("User assigned to role")
      setShowAssignDrawer(false)
      setAssignUserId("")
      setAssignApprovalLimit("")
      setAssignDepartment("")
      fetchUsers()
    } catch {
      toast.error("Failed to assign user")
    }
  }

  const handleRemoveUser = async (userId: string) => {
    if (!confirm("Remove this user from the role?")) return

    try {
      const response = await fetch(`/admin/roles/${id}/users`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId }),
      })

      if (!response.ok) {
        toast.error("Failed to remove user")
        return
      }

      toast.success("User removed from role")
      fetchUsers()
    } catch {
      toast.error("Failed to remove user")
    }
  }

  // Users table - add remove action column dynamically
  const userColumnsWithActions = useMemo(() => [
    ...userColumns,
    userColumnHelper.display({
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <IconButton
          variant="transparent"
          onClick={() => handleRemoveUser(row.original.user_id)}
        >
          <Trash className="text-ui-fg-error" />
        </IconButton>
      ),
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [])

  // Users DataTable
  const sortedUsers = useMemo(() => {
    const result = [...users]
    if (userSorting) {
      const { id: sortId, desc } = userSorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[sortId] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[sortId] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [users, userSorting])

  const pagedUsers = useMemo(
    () =>
      sortedUsers.slice(
        userPagination.pageIndex * userPagination.pageSize,
        (userPagination.pageIndex + 1) * userPagination.pageSize
      ),
    [sortedUsers, userPagination]
  )

  const userTable = useDataTable({
    data: pagedUsers,
    columns: userColumnsWithActions,
    getRowId: (row) => row.id,
    rowCount: users.length,
    isLoading: usersLoading,
    sorting: { state: userSorting, onSortingChange: setUserSorting },
    pagination: { state: userPagination, onPaginationChange: setUserPagination },
  })

  // Approval Permissions DataTable columns (dynamic because of inline edits)
  const approvalPermColumns = useMemo(() => {
    const helper = createDataTableColumnHelper<ApprovalPerm>()
    return [
      helper.accessor("module", {
        header: "Module",
        enableSorting: true,
        sortLabel: "Module",
        cell: ({ getValue }) => <Text className="font-mono text-sm">{getValue()}</Text>,
      }),
      helper.accessor("entity_type", {
        header: "Entity Type",
        enableSorting: true,
        sortLabel: "Entity Type",
        cell: ({ getValue }) => <Text className="font-mono text-sm">{getValue()}</Text>,
      }),
      helper.accessor("approval_limit", {
        header: "Approval Limit",
        enableSorting: true,
        sortLabel: "Approval Limit",
        cell: ({ row }) => {
          const idx = approvalPerms.findIndex((p) => p.id === row.original.id)
          return (
            <Input
              type="number"
              className="w-32"
              value={row.original.approval_limit}
              min={0}
              onChange={(e) =>
                setApprovalPerms((prev) =>
                  prev.map((p, i) =>
                    i === idx
                      ? { ...p, approval_limit: Number(e.target.value) }
                      : p,
                  ),
                )
              }
              disabled={role?.is_system_role}
            />
          )
        },
      }),
      helper.display({
        id: "cross_dept",
        header: "Cross-Dept",
        cell: ({ row }) => {
          const idx = approvalPerms.findIndex((p) => p.id === row.original.id)
          return (
            <Switch
              checked={row.original.can_approve_cross_department}
              onCheckedChange={(v) =>
                setApprovalPerms((prev) =>
                  prev.map((p, i) =>
                    i === idx
                      ? { ...p, can_approve_cross_department: v }
                      : p,
                  ),
                )
              }
              disabled={role?.is_system_role}
            />
          )
        },
      }),
      helper.display({
        id: "high_risk",
        header: "High-Risk",
        cell: ({ row }) => {
          const idx = approvalPerms.findIndex((p) => p.id === row.original.id)
          return (
            <Switch
              checked={row.original.can_approve_high_risk}
              onCheckedChange={(v) =>
                setApprovalPerms((prev) =>
                  prev.map((p, i) =>
                    i === idx
                      ? { ...p, can_approve_high_risk: v }
                      : p,
                  ),
                )
              }
              disabled={role?.is_system_role}
            />
          )
        },
      }),
      helper.display({
        id: "conditions",
        header: "Conditions",
        cell: ({ row }) => (
          <Text className="text-ui-fg-subtle font-mono text-xs">
            {Object.keys(row.original.conditions || {}).length > 0
              ? JSON.stringify(row.original.conditions)
              : "\u2014"}
          </Text>
        ),
      }),
      helper.display({
        id: "actions",
        header: "",
        cell: ({ row }) => {
          if (role?.is_system_role) return null
          const idx = approvalPerms.findIndex((p) => p.id === row.original.id)
          return (
            <IconButton
              variant="transparent"
              onClick={() => handleRemoveApprovalPerm(idx)}
            >
              <Trash className="text-ui-fg-error" />
            </IconButton>
          )
        },
      }),
    ]
   
  }, [approvalPerms, role?.is_system_role])

  const sortedApprovalPerms = useMemo(() => {
    const result = [...approvalPerms]
    if (approvalSorting) {
      const { id: sortId, desc } = approvalSorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[sortId] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[sortId] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [approvalPerms, approvalSorting])

  const pagedApprovalPerms = useMemo(
    () =>
      sortedApprovalPerms.slice(
        approvalPagination.pageIndex * approvalPagination.pageSize,
        (approvalPagination.pageIndex + 1) * approvalPagination.pageSize
      ),
    [sortedApprovalPerms, approvalPagination]
  )

  const approvalTable = useDataTable({
    data: pagedApprovalPerms,
    columns: approvalPermColumns,
    getRowId: (row) => row.id,
    rowCount: approvalPerms.length,
    isLoading: approvalPermsLoading,
    sorting: { state: approvalSorting, onSortingChange: setApprovalSorting },
    pagination: { state: approvalPagination, onPaginationChange: setApprovalPagination },
  })

  // Field Permissions DataTable columns (dynamic due to inline select)
  const fieldPermColumns = useMemo(() => {
    return [
      fieldPermColumnHelper.accessor("field_name", {
        header: "Field",
        enableSorting: true,
        sortLabel: "Field",
        cell: ({ row }) => (
          <div>
            <Text className="font-mono text-sm">{row.original.field_name}</Text>
            <Text className="text-ui-fg-muted text-xs">{row.original.display_name}</Text>
          </div>
        ),
      }),
      fieldPermColumnHelper.accessor("category", {
        header: "Category",
        enableSorting: true,
        sortLabel: "Category",
        cell: ({ getValue }) => (
          <Text className="text-ui-fg-subtle text-sm">{getValue() || "-"}</Text>
        ),
      }),
      fieldPermColumnHelper.accessor("sensitivity", {
        header: "Sensitivity",
        enableSorting: true,
        sortLabel: "Sensitivity",
        cell: ({ getValue }) => (
          <Badge color={SENS_COLORS[getValue()] || "grey"} size="small">
            {getValue()}
          </Badge>
        ),
      }),
      fieldPermColumnHelper.accessor("default_permission", {
        header: "Default",
        cell: ({ getValue }) => (
          <Badge color={PERM_COLORS[getValue()] || "grey"} size="small">
            {getValue()}
          </Badge>
        ),
      }),
      fieldPermColumnHelper.display({
        id: "role_override",
        header: "Role Override",
        cell: ({ row }) => (
          <Select
            value={row.original.permission || "__default__"}
            onValueChange={(v) =>
              handleFieldPermissionChange(
                row.original.field_definition_id,
                v === "__default__" ? null : v,
              )
            }
            disabled={role?.is_system_role}
          >
            <Select.Trigger className="w-[130px]">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="__default__">Use Default</Select.Item>
              <Select.Item value="hidden">Hidden</Select.Item>
              <Select.Item value="masked">Masked</Select.Item>
              <Select.Item value="view">View Only</Select.Item>
              <Select.Item value="edit">Edit</Select.Item>
              <Select.Item value="full">Full</Select.Item>
            </Select.Content>
          </Select>
        ),
      }),
      fieldPermColumnHelper.accessor("effective_permission", {
        header: "Effective",
        cell: ({ getValue }) => (
          <Badge color={PERM_COLORS[getValue()] || "grey"} size="small">
            {getValue()}
          </Badge>
        ),
      }),
    ]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldPermissions, role?.is_system_role])

  const sortedFieldPerms = useMemo(() => {
    const result = [...fieldPermissions]
    if (fieldPermSorting) {
      const { id: sortId, desc } = fieldPermSorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[sortId] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[sortId] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [fieldPermissions, fieldPermSorting])

  const pagedFieldPerms = useMemo(
    () =>
      sortedFieldPerms.slice(
        fieldPermPagination.pageIndex * fieldPermPagination.pageSize,
        (fieldPermPagination.pageIndex + 1) * fieldPermPagination.pageSize
      ),
    [sortedFieldPerms, fieldPermPagination]
  )

  const fieldPermTable = useDataTable({
    data: pagedFieldPerms,
    columns: fieldPermColumns,
    getRowId: (row) => row.field_definition_id,
    rowCount: fieldPermissions.length,
    isLoading: fieldPermsLoading,
    sorting: { state: fieldPermSorting, onSortingChange: setFieldPermSorting },
    pagination: { state: fieldPermPagination, onPaginationChange: setFieldPermPagination },
  })

  if (loading) {
    return (
      <Container className="p-6">
        <Text>Loading...</Text>
      </Container>
    )
  }

  if (!role) return null

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/settings/access/roles">
            <Button variant="transparent" size="small">
              <ArrowLeft />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Heading level="h1">{role.name}</Heading>
              {role.is_system_role && (
                <Badge color="blue">System</Badge>
              )}
              <Badge color={role.is_active ? "green" : "grey"}>
                {role.is_active ? "Active" : "Inactive"}
              </Badge>
            </div>
            {role.description && (
              <Text className="text-ui-fg-subtle">{role.description}</Text>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {!role.is_system_role && (
            <>
              <Button
                variant="secondary"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete"}
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "Saving..." : "Save Changes"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <Tabs.List className="px-6">
          <Tabs.Trigger value="overview">Overview & Permissions</Tabs.Trigger>
          {APP_FEATURES.approvalLimits && (
          <Tabs.Trigger value="approval-permissions">
            Approval Permissions ({approvalPerms.length})
          </Tabs.Trigger>
          )}
          <Tabs.Trigger value="field-permissions">
            Field Permissions
          </Tabs.Trigger>
          <Tabs.Trigger value="users">
            Users ({users.length})
          </Tabs.Trigger>
        </Tabs.List>

        {/* Overview Tab */}
        <Tabs.Content value="overview">
          <div className="grid grid-cols-1 gap-0 lg:grid-cols-3">
            <div className="divide-y lg:col-span-2">
              <div className="px-6 py-4">
                <Heading level="h2" className="mb-4">
                  Basic Information
                </Heading>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <Label>
                      Role Name <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      className="mt-2"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={role.is_system_role}
                    />
                  </div>
                  <div>
                    <Label>Description</Label>
                    <Textarea
                      className="mt-2"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      disabled={role.is_system_role}
                    />
                  </div>
                </div>
              </div>

              <div className="px-6 py-4">
                <Heading level="h2" className="mb-4">
                  Role Attributes
                </Heading>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <Label>Seniority Level</Label>
                    <Select
                      value={seniorityLevel}
                      onValueChange={setSeniorityLevel}
                      disabled={role.is_system_role}
                    >
                      <Select.Trigger className="mt-2">
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Content>
                        <Select.Item value="junior">Junior</Select.Item>
                        <Select.Item value="mid">Mid-Level</Select.Item>
                        <Select.Item value="senior">Senior</Select.Item>
                        <Select.Item value="lead">Lead</Select.Item>
                        <Select.Item value="manager">Manager</Select.Item>
                        <Select.Item value="director">Director</Select.Item>
                      </Select.Content>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-4 pt-6">
                    <div className="flex items-center justify-between">
                      <Label>Cross-Department Approval</Label>
                      <Switch
                        checked={crossDept}
                        onCheckedChange={setCrossDept}
                        disabled={role.is_system_role}
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label>High-Risk Approval</Label>
                      <Switch
                        checked={highRisk}
                        onCheckedChange={setHighRisk}
                        disabled={role.is_system_role}
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label>Active</Label>
                      <Switch
                        checked={isActive}
                        onCheckedChange={setIsActive}
                        disabled={role.is_system_role}
                      />
                    </div>
                  </div>
                </div>

                {APP_FEATURES.approvalLimits && (
                <div className="mt-6">
                  <ApprovalLimitIndicator
                    value={approvalLimit}
                    onChange={setApprovalLimit}
                    seniorityLevel={seniorityLevel}
                    disabled={role.is_system_role}
                  />
                </div>
                )}
              </div>

              <div className="px-6 py-4">
                <Heading level="h2" className="mb-4">
                  Permissions
                </Heading>
                <Text className="text-ui-fg-subtle mb-4">
                  Select which actions this role can perform on each resource.
                  Use presets for quick configuration or expand each module for
                  fine-grained control.
                </Text>
                <PermissionMatrix
                  permissions={permissions}
                  conditions={conditions}
                  onChange={handlePermissionsChange}
                  disabled={role.is_system_role}
                />
              </div>
            </div>

            <div className="border-l px-6 py-4">
              <RoleSummary
                name={name}
                seniorityLevel={seniorityLevel}
                approvalLimit={approvalLimit}
                crossDept={crossDept}
                highRisk={highRisk}
                permissions={permissions}
              />
            </div>
          </div>
        </Tabs.Content>

        {APP_FEATURES.approvalLimits && (
          <>
        {/* Approval Permissions Tab */}
        <Tabs.Content value="approval-permissions">
          <div className="px-6 py-4">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <Heading level="h2">Approval Permissions</Heading>
                <Text className="text-ui-fg-subtle text-sm">
                  Define per-module approval authority for this role. Falls back
                  to the global Approval Limit above when no module-specific
                  record exists.
                </Text>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => setShowAddApprovalPerm(true)}
                  disabled={role.is_system_role}
                >
                  <PlusMini />
                  Add Module
                </Button>
                <Button
                  variant="primary"
                  size="small"
                  onClick={handleSaveApprovalPermissions}
                  disabled={approvalPermsSaving || role.is_system_role}
                >
                  {approvalPermsSaving ? "Saving..." : "Save"}
                </Button>
              </div>
            </div>

            {approvalPermsLoading ? (
              <Text className="py-10 text-center">Loading...</Text>
            ) : approvalPerms.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10">
                <Text className="text-ui-fg-subtle">
                  No module-specific approval permissions configured
                </Text>
                <Text className="text-ui-fg-muted text-sm">
                  The role&apos;s global Approval Limit applies to all modules
                </Text>
                {!role.is_system_role && (
                  <Button
                    variant="secondary"
                    className="mt-4"
                    onClick={() => setShowAddApprovalPerm(true)}
                  >
                    Add first module
                  </Button>
                )}
              </div>
            ) : (
              <DataTable instance={approvalTable}>
                <DataTable.Table />
                <DataTable.Pagination />
              </DataTable>
            )}
          </div>
        </Tabs.Content>
          </>
        )}

        {/* Field Permissions Tab */}
        <Tabs.Content value="field-permissions">
          <div className="px-6 py-4">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <Heading level="h2">Field-Level Permissions</Heading>
                <Text className="text-ui-fg-subtle text-sm">
                  Control which fields this role can view, edit, or have masked
                  per module
                </Text>
              </div>
              <div className="flex items-center gap-3">
                <Select
                  value={fieldPermsModule}
                  onValueChange={setFieldPermsModule}
                >
                  <Select.Trigger className="w-[180px]">
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="purchase_order">
                      Purchase Orders
                    </Select.Item>
                    <Select.Item value="vendor">Vendors</Select.Item>
                    <Select.Item value="contract">Contracts</Select.Item>
                    <Select.Item value="document">Documents</Select.Item>
                  </Select.Content>
                </Select>
                <Button
                  variant="primary"
                  size="small"
                  onClick={handleSaveFieldPermissions}
                  disabled={fieldPermsSaving || role.is_system_role}
                >
                  {fieldPermsSaving ? "Saving..." : "Save Field Permissions"}
                </Button>
              </div>
            </div>

            {/* Quick presets */}
            {!role.is_system_role && (
              <div className="bg-ui-bg-subtle mb-4 flex items-center gap-2 rounded-lg p-3">
                <Text className="text-ui-fg-subtle text-sm">Quick presets:</Text>
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() =>
                    setFieldPermissions((prev) =>
                      prev.map((fp) => ({
                        ...fp,
                        permission: "hidden",
                        effective_permission: "hidden",
                      })),
                    )
                  }
                >
                  Hide All
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() =>
                    setFieldPermissions((prev) =>
                      prev.map((fp) => ({
                        ...fp,
                        permission: "view",
                        effective_permission: "view",
                      })),
                    )
                  }
                >
                  View All
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() =>
                    setFieldPermissions((prev) =>
                      prev.map((fp) => ({
                        ...fp,
                        permission: "edit",
                        effective_permission: "edit",
                      })),
                    )
                  }
                >
                  Edit All
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() =>
                    setFieldPermissions((prev) =>
                      prev.map((fp) => ({
                        ...fp,
                        permission: null,
                        effective_permission: fp.default_permission,
                      })),
                    )
                  }
                >
                  Reset to Defaults
                </Button>
              </div>
            )}

            {fieldPermsLoading ? (
              <Text className="py-10 text-center">Loading...</Text>
            ) : fieldPermissions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10">
                <Text className="text-ui-fg-subtle">
                  No field definitions found for this module
                </Text>
                <Text className="text-ui-fg-muted text-sm">
                  Seed field definitions first via the Field Definitions page
                </Text>
              </div>
            ) : (
              <DataTable instance={fieldPermTable}>
                <DataTable.Table />
                <DataTable.Pagination />
              </DataTable>
            )}
          </div>
        </Tabs.Content>

        {/* Users Tab */}
        <Tabs.Content value="users">
          <div className="px-6 py-4">
            <div className="mb-4 flex items-center justify-between">
              <Heading level="h2">Assigned Users</Heading>
              <div className="flex gap-2">
                <IconButton variant="transparent" onClick={fetchUsers}>
                  <ArrowPath />
                </IconButton>
                <Button
                  variant="secondary"
                  onClick={() => setShowAssignDrawer(true)}
                >
                  <PlusMini />
                  Assign User
                </Button>
              </div>
            </div>

            {usersLoading ? (
              <Text>Loading...</Text>
            ) : users.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10">
                <Text className="text-ui-fg-subtle">
                  No users assigned to this role
                </Text>
                <Button
                  variant="secondary"
                  className="mt-4"
                  onClick={() => setShowAssignDrawer(true)}
                >
                  Assign a user
                </Button>
              </div>
            ) : (
              <DataTable instance={userTable}>
                <DataTable.Table />
                <DataTable.Pagination />
              </DataTable>
            )}
          </div>
        </Tabs.Content>
      </Tabs>

      {/* Add Approval Permission Drawer */}
      <Drawer open={showAddApprovalPerm} onOpenChange={setShowAddApprovalPerm}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Add Module Approval Permission</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="space-y-4">
            <div>
              <Label>
                Module <span className="text-red-500">*</span>
              </Label>
              <Input
                className="mt-2"
                value={newApprovalPerm.module}
                onChange={(e) =>
                  setNewApprovalPerm((p) => ({ ...p, module: e.target.value }))
                }
                placeholder="e.g. purchase_orders"
              />
            </div>
            <div>
              <Label>
                Entity Type <span className="text-red-500">*</span>
              </Label>
              <Input
                className="mt-2"
                value={newApprovalPerm.entity_type}
                onChange={(e) =>
                  setNewApprovalPerm((p) => ({
                    ...p,
                    entity_type: e.target.value,
                  }))
                }
                placeholder="e.g. PurchaseOrder"
              />
            </div>
            <div>
              <Label>Approval Limit</Label>
              <Input
                className="mt-2"
                type="number"
                min={0}
                value={newApprovalPerm.approval_limit}
                onChange={(e) =>
                  setNewApprovalPerm((p) => ({
                    ...p,
                    approval_limit: Number(e.target.value),
                  }))
                }
                placeholder="0"
              />
            </div>
            <div className="flex items-center justify-between">
              <Label>Cross-Department Approval</Label>
              <Switch
                checked={newApprovalPerm.can_approve_cross_department}
                onCheckedChange={(v) =>
                  setNewApprovalPerm((p) => ({
                    ...p,
                    can_approve_cross_department: v,
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between">
              <Label>High-Risk Approval</Label>
              <Switch
                checked={newApprovalPerm.can_approve_high_risk}
                onCheckedChange={(v) =>
                  setNewApprovalPerm((p) => ({
                    ...p,
                    can_approve_high_risk: v,
                  }))
                }
              />
            </div>
            <div>
              <Label>Conditions (JSON)</Label>
              <Textarea
                className="mt-2 font-mono text-sm"
                rows={4}
                value={newApprovalPerm.conditions_raw}
                onChange={(e) =>
                  setNewApprovalPerm((p) => ({
                    ...p,
                    conditions_raw: e.target.value,
                  }))
                }
                placeholder='{"max_amount": 1000, "require_notes": true}'
              />
              <Text className="text-ui-fg-subtle mt-1 text-xs">
                Optional conditions e.g. max_amount, require_notes, same_department_only
              </Text>
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Button
              variant="secondary"
              onClick={() => setShowAddApprovalPerm(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleAddApprovalPerm}>Add</Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* Assign User Drawer */}
      <Drawer open={showAssignDrawer} onOpenChange={setShowAssignDrawer}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Assign User to Role</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="space-y-4">
            <div>
              <Label>
                User <span className="text-red-500">*</span>
              </Label>
              <div className="mt-2">
                <UserTypeahead
                  value={assignUserId}
                  onChange={setAssignUserId}
                  fetchOptions={fetchUserOptions}
                  resolveLabel={resolveUserLabel}
                  placeholder="Search users…"
                />
              </div>
            </div>
            {APP_FEATURES.approvalLimits && (
            <div>
              <Label>Custom Approval Limit (INR)</Label>
              <Input
                className="mt-2"
                type="number"
                value={assignApprovalLimit}
                onChange={(e) => setAssignApprovalLimit(e.target.value)}
                placeholder="Override role's approval limit"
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
            <Button onClick={handleAssignUser}>Assign</Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

export default RoleDetailPage
