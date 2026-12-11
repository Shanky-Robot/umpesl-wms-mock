import { ModuleGate } from "../../../../components/permission-gate"
import {
  Container,
  Heading,
  Button,
  Text,
  Input,
  Label,
  Badge,
  Drawer,
  Checkbox,
  toast,
  Toaster,
  IconButton,
  Prompt,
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
import { PlusMini, Trash, ArrowPath } from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"

interface InviteRole {
  role_id: string
  role_name?: string
}

interface Invitation {
  email: string
  roles: InviteRole[]
  department?: string
  reporting_manager?: string
  invited_by: string
  created_at: string
  resend_count: number
  resend_limit: number
}

interface AvailableRole {
  id: string
  name: string
  is_active: boolean
}

/** Build the accept-invite URL from a raw token */
function buildInviteUrl(token: string) {
  return `${window.location.origin}/app/accept-invite?token=${token}`
}

/**
 * Collapse the invitation list to one row per email (case-insensitive). Guards
 * against the backend ever returning the same person under different casing
 * (the DELETE handler lowercases the email but create may not), which the
 * grid's `getRowId: row => row.email` would otherwise render as duplicate rows.
 */
function dedupeByEmail(list: Invitation[]): Invitation[] {
  const seen = new Map<string, Invitation>()
  for (const inv of list) {
    const key = (inv.email || "").trim().toLowerCase()
    if (!seen.has(key)) seen.set(key, inv)
  }
  return [...seen.values()]
}

const columnHelper = createDataTableColumnHelper<Invitation>()

const filterDefinitions: FilterDefinition[] = [
  {
    field: "email",
    label: "Email",
    type: "text",
    placeholder: "Filter by email...",
  },
  {
    field: "invited_by",
    label: "Invited By",
    type: "text",
    placeholder: "Filter by inviter...",
  },
  {
    field: "department",
    label: "Department",
    type: "text",
    placeholder: "Filter by department...",
  },
  {
    field: "created_at",
    label: "Date",
    type: "date",
  },
]

const InvitationsPage = () => {
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [loading, setLoading] = useState(true)
  const [showDrawer, setShowDrawer] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmRevokeEmail, setConfirmRevokeEmail] = useState<string | null>(null)
  const [revoking, setRevoking] = useState(false)
  // Bumped on every (re)fetch so the enhanced DataTable remounts and fully
  // replaces its rows instead of doing an async merge that briefly duplicates.
  const [tableVersion, setTableVersion] = useState(0)

  // Invite form state
  const [email, setEmail] = useState("")
  const [department, setDepartment] = useState("")
  const [reportingManager, setReportingManager] = useState("")
  const [selectedRoleIds, setSelectedRoleIds] = useState<Set<string>>(new Set())
  const [availableRoles, setAvailableRoles] = useState<AvailableRole[]>([])

  // Copy-link state (drawer)
  const [pendingInviteUrl, setPendingInviteUrl] = useState<string | null>(null)
  const [drawerCopied, setDrawerCopied] = useState(false)

  // DataTable state
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  const fetchInvitations = async () => {
    setLoading(true)
    try {
      const response = await fetch("/admin/invite-roles")
      const data = await response.json()
      setInvitations(dedupeByEmail(data.invitations || []))
      setTableVersion((v) => v + 1)
    } catch {
      toast.error("Failed to load invitations")
    } finally {
      setLoading(false)
    }
  }

  const fetchRoles = async () => {
    try {
      const response = await fetch("/admin/roles")
      const data = await response.json()
      setAvailableRoles(
        (data.data || []).filter((r: AvailableRole) => r.is_active),
      )
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    fetchInvitations()
    fetchRoles()
  }, [])

  const handleToggleRole = (roleId: string, checked: boolean) => {
    const newSelected = new Set(selectedRoleIds)
    if (checked) {
      newSelected.add(roleId)
    } else {
      newSelected.delete(roleId)
    }
    setSelectedRoleIds(newSelected)
  }

  const handleSubmitInvite = async () => {
    if (!email.trim()) {
      toast.error("Email is required")
      return
    }
    if (selectedRoleIds.size === 0) {
      toast.error("Select at least one role")
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch("/admin/invite-roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          role_ids: Array.from(selectedRoleIds),
          department: department.trim() || undefined,
          reporting_manager: reportingManager.trim() || undefined,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        toast.error(
          error.message || error.errors?.[0]?.message || "Failed to send invite",
        )
        return
      }

      const data = await response.json()
      fetchInvitations()

      if (data.roles_assigned) {
        toast.success(
          `Roles assigned to existing user (${data.assigned_count} role(s))`,
        )
        setShowDrawer(false)
        resetForm()
      } else if (data.email_sent === false && data.invite?.token) {
        setPendingInviteUrl(buildInviteUrl(data.invite.token))
      } else if (data.email_sent) {
        toast.success("Invitation sent successfully")
        setShowDrawer(false)
        resetForm()
      } else {
        toast.error(data.email_error || "Failed to send invitation email")
        setShowDrawer(false)
        resetForm()
      }
    } catch {
      toast.error("Failed to send invite")
    } finally {
      setSubmitting(false)
    }
  }

  const handleCopyDrawerLink = async () => {
    if (!pendingInviteUrl) return
    try {
      await navigator.clipboard.writeText(pendingInviteUrl)
      setDrawerCopied(true)
      setTimeout(() => setDrawerCopied(false), 2000)
    } catch {
      toast.error("Copy failed -- please select the link text manually")
    }
  }

  const handleDoneWithDrawerLink = () => {
    setPendingInviteUrl(null)
    setDrawerCopied(false)
    setShowDrawer(false)
    resetForm()
  }

  const handleCloseDrawer = (open: boolean) => {
    if (!open) {
      setPendingInviteUrl(null)
      setDrawerCopied(false)
      setShowDrawer(false)
      resetForm()
    } else {
      setShowDrawer(true)
    }
  }

  const handleRevokeConfirmed = async () => {
    if (!confirmRevokeEmail) return
    setRevoking(true)
    try {
      const response = await fetch(
        `/admin/invite-roles?email=${encodeURIComponent(confirmRevokeEmail)}`,
        { method: "DELETE" },
      )

      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        toast.error(body.message || "Failed to revoke invitation")
        return
      }

      toast.success("Invitation revoked")
      fetchInvitations()
    } catch {
      toast.error("Failed to revoke invitation")
    } finally {
      setRevoking(false)
      setConfirmRevokeEmail(null)
    }
  }

  const resetForm = () => {
    setEmail("")
    setDepartment("")
    setReportingManager("")
    setSelectedRoleIds(new Set())
  }

  // Table columns (using closures for action handlers)
  const tableColumns = useMemo(() => [
    columnHelper.accessor("email", {
      header: "Email",
      enableSorting: true,
      sortLabel: "Email",
      cell: ({ row }) => (
        <Text className="font-medium">{row.original.email}</Text>
      ),
    }),
    columnHelper.display({
      id: "roles",
      header: "Pre-assigned Roles",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.roles.map((r) => (
            <Badge key={r.role_id} color="purple" size="small">
              {r.role_name || r.role_id}
            </Badge>
          ))}
        </div>
      ),
    }),
    columnHelper.display({
      id: "department",
      header: "Department",
      cell: ({ row }) =>
        row.original.department || <Text className="text-ui-fg-subtle">-</Text>,
    }),
    columnHelper.accessor("invited_by", {
      header: "Invited By",
      enableSorting: true,
      sortLabel: "Invited By",
      cell: ({ getValue }) => (
        <Text className="text-ui-fg-subtle">{getValue()}</Text>
      ),
    }),
    columnHelper.accessor("created_at", {
      header: "Date",
      enableSorting: true,
      sortLabel: "Date",
      cell: ({ getValue }) => (
        <Text className="text-ui-fg-subtle text-sm">
          {new Date(getValue()).toLocaleDateString()}
        </Text>
      ),
    }),
    columnHelper.display({
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div className="flex items-center justify-end">
          <IconButton
            variant="transparent"
            title="Revoke invitation"
            onClick={() => setConfirmRevokeEmail(row.original.email)}
          >
            <Trash className="text-ui-fg-error" />
          </IconButton>
        </div>
      ),
    }),
  ], [])

  // Client-side filtering/sorting
  const processedInvitations = useMemo(() => {
    let result = [...invitations]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (inv) =>
          inv.email.toLowerCase().includes(term) ||
          inv.invited_by.toLowerCase().includes(term) ||
          (inv.department && inv.department.toLowerCase().includes(term)) ||
          inv.roles.some((r) => (r.role_name || r.role_id).toLowerCase().includes(term))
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
  }, [invitations, search, filtering, sorting])

  const pagedInvitations = useMemo(
    () =>
      processedInvitations.slice(
        pagination.pageIndex * pagination.pageSize,
        (pagination.pageIndex + 1) * pagination.pageSize
      ),
    [processedInvitations, pagination]
  )

  const table = useDataTable({
    data: pagedInvitations,
    columns: tableColumns,
    getRowId: (row) => row.email,
    rowCount: processedInvitations.length,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  return (
    <>
    <Toaster />

    {/* Revoke confirmation — a page-level Prompt (renders outside the data grid,
        so it fires reliably regardless of the enhanced-table cell lifecycle). */}
    <Prompt
      open={!!confirmRevokeEmail}
      onOpenChange={(open) => !open && setConfirmRevokeEmail(null)}
    >
      <Prompt.Content>
        <Prompt.Header>
          <Prompt.Title>Revoke invitation</Prompt.Title>
          <Prompt.Description>
            Revoke all pre-assignments for{" "}
            <strong>{confirmRevokeEmail}</strong>? This cannot be undone.
          </Prompt.Description>
        </Prompt.Header>
        <Prompt.Footer>
          <Prompt.Cancel disabled={revoking}>Cancel</Prompt.Cancel>
          <Prompt.Action onClick={handleRevokeConfirmed} disabled={revoking}>
            {revoking ? "Revoking…" : "Revoke"}
          </Prompt.Action>
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>

    <Container className="divide-y p-0">

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Invitations</Heading>
          <Text className="text-ui-fg-subtle">
            Invite users and pre-assign roles before they accept
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchInvitations}>
            <ArrowPath />
          </IconButton>
          <Button onClick={() => setShowDrawer(true)}>
            <PlusMini />
            Invite User
          </Button>
        </div>
      </div>

      {/* DataTable */}
      <DataTable key={tableVersion} instance={table}>
        <DataTable.Toolbar
          filterDefinitions={filterDefinitions}
          searchField="email"
          searchPlaceholder="Search invitations..."
          savedViewsKey="invitations-views"
        />
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>

      {/* Invite User Drawer */}
      <Drawer open={showDrawer} onOpenChange={handleCloseDrawer}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>
              {pendingInviteUrl ? "Share Invite Link" : "Invite User"}
            </Drawer.Title>
          </Drawer.Header>

          {pendingInviteUrl ? (
            <>
              <Drawer.Body className="space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-900/20">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 text-xl">&#x26A0;&#xFE0F;</span>
                    <div>
                      <Text className="font-medium text-amber-800 dark:text-amber-200">
                        Email delivery failed
                      </Text>
                      <Text className="mt-1 text-sm text-amber-700 dark:text-amber-300">
                        The invitation was created but the email could not be
                        sent. Copy the link below and share it manually with
                        the invitee.
                      </Text>
                    </div>
                  </div>
                </div>

                <div>
                  <Label>Invite Link</Label>
                  <div className="mt-2 flex gap-2">
                    <Input
                      className="font-mono text-xs"
                      value={pendingInviteUrl}
                      readOnly
                      onClick={(e) => (e.target as HTMLInputElement).select()}
                    />
                    <Button
                      variant="secondary"
                      onClick={handleCopyDrawerLink}
                    >
                      {drawerCopied ? "Copied!" : "Copy"}
                    </Button>
                  </div>
                </div>

                <div className="rounded-lg border border-ui-border-base p-4">
                  <Text className="mb-2 text-sm font-medium">
                    Fix email delivery
                  </Text>
                  <Text className="text-ui-fg-subtle text-xs leading-relaxed">
                    1. Verify your <span className="font-mono">.env</span> has
                    valid SMTP credentials:{" "}
                    <span className="font-mono">SMTP_HOST</span>,{" "}
                    <span className="font-mono">SMTP_USER</span>,{" "}
                    <span className="font-mono">SMTP_PASS</span>.
                    <br />
                    2. For Gmail, use an{" "}
                    <span className="font-mono">App Password</span> (not your
                    regular password).
                    <br />
                    3. Restart the server and check the console for{" "}
                    <span className="font-mono">[SmtpEmailService] SMTP ready</span>.
                  </Text>
                </div>
              </Drawer.Body>
              <Drawer.Footer>
                <Button className="w-full" onClick={handleDoneWithDrawerLink}>
                  Done
                </Button>
              </Drawer.Footer>
            </>
          ) : (
            <>
              <Drawer.Body className="space-y-4">
                <div>
                  <Label>
                    Email <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    className="mt-2"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@company.com"
                  />
                </div>

                <div>
                  <Label>
                    Roles <span className="text-red-500">*</span>
                  </Label>
                  <Text className="text-ui-fg-subtle mb-2 text-xs">
                    Select roles to pre-assign when the user accepts the
                    invitation
                  </Text>
                  {availableRoles.length === 0 ? (
                    <Text className="text-ui-fg-subtle text-sm">
                      No active roles available
                    </Text>
                  ) : (
                    <div className="space-y-2 rounded-lg border p-3">
                      {availableRoles.map((role) => (
                        <label
                          key={role.id}
                          className="flex cursor-pointer items-center gap-2"
                        >
                          <Checkbox
                            checked={selectedRoleIds.has(role.id)}
                            onCheckedChange={(checked) =>
                              handleToggleRole(role.id, !!checked)
                            }
                          />
                          <span className="text-sm">{role.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <Label>Department</Label>
                  <Input
                    className="mt-2"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g., procurement, finance"
                  />
                  <Text className="text-ui-fg-subtle mt-1 text-xs">
                    Pre-configure department for this user
                  </Text>
                </div>

                <div>
                  <Label>Reporting Manager</Label>
                  <Input
                    className="mt-2"
                    value={reportingManager}
                    onChange={(e) => setReportingManager(e.target.value)}
                    placeholder="e.g., manager@company.com"
                  />
                </div>
              </Drawer.Body>
              <Drawer.Footer>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowDrawer(false)
                    resetForm()
                  }}
                >
                  Cancel
                </Button>
                <Button onClick={handleSubmitInvite} disabled={submitting}>
                  {submitting ? "Sending..." : "Send Invite"}
                </Button>
              </Drawer.Footer>
            </>
          )}
        </Drawer.Content>
      </Drawer>
    </Container>
    </>
  )
}

// NO `defineRouteConfig` — the Invitations module has been folded into the
// canonical Users console (`settings/access/users`): pending invites now show as
// rows with an "Invited" status, and the "Invite user" button opens the same
// drawer. The route stays reachable by URL for deep links but no longer shows a
// nav entry. FEAT-CORTEX-UI-16072026-011 — Users/Invitations merge.

const InvitationsPageGated = () => (
  <ModuleGate resource="role" label="Invitations">
    <InvitationsPage />
  </ModuleGate>
)

export default InvitationsPageGated
