import {
  Container,
  Heading,
  Text,
  Badge,
  Button,
  DropdownMenu,
  IconButton,
  Drawer,
  Prompt,
  Input,
  Label,
  Textarea,
  Checkbox,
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
import {
  EllipsisHorizontal,
  MinusCircle,
  ArrowPath,
  Key,
  Trash,
  User,
  PlusMini,
} from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"

import { ModuleGate } from "../../../../components/permission-gate"
import type { FilterDefinition } from "../../../../types/data-grid.types"
import {
  EMPTY_INVITE_SCOPE,
  InviteScopeFields,
  type InviteScopeValue,
} from "../../../../components/wms/invite-scope-fields"

// ── Types ──────────────────────────────────────────────────────────────────

/** Raw account as returned by the better-auth admin `/admin/auth/users` list. */
interface AuthUser {
  id: string
  email: string
  name: string | null
  role: string | null
  banned: boolean
  banReason: string | null
  banExpires: string | null
  emailVerified: boolean
  twoFactorEnabled: boolean
  createdAt: string
  /** Whether this identity is linked to a Medusa user (impersonation-eligible). */
  bound?: boolean
}

/** Raw pending invitation as returned by `/admin/invite-roles`. */
interface Invitation {
  email: string
  roles: { role_id: string; role_name?: string }[]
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

/**
 * A single row in the merged Users console. `kind` discriminates a live account
 * from a not-yet-accepted invitation so the two data sources render in one list
 * with a shared Status column.
 */
type UnifiedRow =
  | {
      kind: "account"
      id: string
      email: string
      name: string | null
      status: "active" | "banned"
      roles: string[]
      twoFactorEnabled: boolean
      createdAt: string
      account: AuthUser
    }
  | {
      kind: "invite"
      id: string
      email: string
      name: null
      status: "invited"
      roles: string[]
      twoFactorEnabled: false
      createdAt: string
      invite: Invitation
    }

/**
 * Why an identity can't be impersonated, or `null` when it can. Mirrors the
 * better-auth plugin's `isImpersonatableTarget` (self / admin / banned / not a
 * Medusa user); the server-side `/admin/auth/users/:id/impersonate` guard is the
 * authoritative backstop.
 */
const impersonationBlockedReason = (
  u: AuthUser,
  currentEmail: string | null
): string | null => {
  if (currentEmail && (u.email ?? "").toLowerCase() === currentEmail.toLowerCase()) {
    return "This is you"
  }
  if (
    (u.role ?? "")
      .split(",")
      .map((r) => r.trim())
      .includes("admin")
  ) {
    return "Admins can't be impersonated"
  }
  if (u.banned) {
    return "User is banned"
  }
  if (!u.bound) {
    return "No Medusa account"
  }
  return null
}

const PAGE_SIZE = 20

/** Build the accept-invite URL from a raw token. */
const buildInviteUrl = (token: string) =>
  `${window.location.origin}/app/accept-invite?token=${token}`

// ── Helpers ────────────────────────────────────────────────────────────────

const initials = (nameOrEmail: string): string => {
  const src = (nameOrEmail || "?").trim()
  const parts = src.split(/[\s@._-]+/).filter(Boolean)
  return (parts[0]?.[0] ?? "?").toUpperCase() + (parts[1]?.[0] ?? "").toUpperCase()
}

// ── Columns ────────────────────────────────────────────────────────────────

const columnHelper = createDataTableColumnHelper<UnifiedRow>()

const FILTER_DEFINITIONS: FilterDefinition[] = [
  { field: "email", label: "Email", type: "text", placeholder: "Filter by email..." },
  {
    field: "status",
    label: "Status",
    type: "select",
    options: [
      { label: "Active", value: "active" },
      { label: "Banned", value: "banned" },
      { label: "Invited", value: "invited" },
    ],
  },
]

const UsersPage = () => {
  const navigate = useNavigate()
  const [accounts, setAccounts] = useState<AuthUser[]>([])
  const [invites, setInvites] = useState<Invitation[]>([])
  const [roleMap, setRoleMap] = useState<Record<string, string[]>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  })

  // Account action modal state — one at a time.
  const [banTarget, setBanTarget] = useState<AuthUser | null>(null)
  const [banReason, setBanReason] = useState("")
  const [banExpiresHours, setBanExpiresHours] = useState("")
  const [pwTarget, setPwTarget] = useState<AuthUser | null>(null)
  const [pwValue, setPwValue] = useState("")
  const [confirm, setConfirm] = useState<
    { kind: "unban" | "revoke-sessions" | "delete"; user: AuthUser } | null
  >(null)
  const [revokeInviteEmail, setRevokeInviteEmail] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The signed-in admin's email — used to detect a self-delete and log out.
  const [currentEmail, setCurrentEmail] = useState<string | null>(null)

  // Invite drawer state.
  const [inviteOpen, setInviteOpen] = useState(false)
  const [availableRoles, setAvailableRoles] = useState<AvailableRole[]>([])
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteDepartment, setInviteDepartment] = useState("")
  const [inviteManager, setInviteManager] = useState("")
  const [inviteRoleIds, setInviteRoleIds] = useState<Set<string>>(new Set())
  // WMS: the invitee's ULB / areas (bounded by the inviter, server-checked).
  const [inviteScope, setInviteScope] = useState<InviteScopeValue>(EMPTY_INVITE_SCOPE)
  const [inviting, setInviting] = useState(false)
  const [pendingInviteUrl, setPendingInviteUrl] = useState<string | null>(null)
  const [inviteCopied, setInviteCopied] = useState(false)

  useEffect(() => {
    fetch("/admin/users/me", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCurrentEmail(d?.user?.email ?? null))
      .catch(() => setCurrentEmail(null))
  }, [])

  const fetchAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [accRes, invRes, mapRes] = await Promise.all([
        fetch("/admin/auth/users?limit=200", { credentials: "include" }),
        fetch("/admin/invite-roles", { credentials: "include" }),
        fetch("/admin/access/user-role-map", { credentials: "include" }),
      ])
      if (!accRes.ok) throw new Error(`Request failed (${accRes.status})`)
      const accData = await accRes.json()
      setAccounts((accData.users ?? []) as AuthUser[])
      // Invites + role map are decorative — degrade gracefully if either fails.
      setInvites(
        invRes.ok ? (((await invRes.json()).invitations ?? []) as Invitation[]) : []
      )
      setRoleMap(mapRes.ok ? ((await mapRes.json()).map ?? {}) : {})
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users")
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchRoles = useCallback(async () => {
    try {
      const res = await fetch("/admin/roles?limit=100&is_active=true", {
        credentials: "include",
      })
      const data = await res.json()
      setAvailableRoles(
        ((data.data ?? []) as AvailableRole[]).filter((r) => r.is_active)
      )
    } catch {
      // ignore — the drawer surfaces "no active roles" on its own.
    }
  }, [])

  useEffect(() => {
    fetchAll()
    fetchRoles()
  }, [fetchAll, fetchRoles])

  // ── Merge accounts + invitations into one row set ────────────────────────
  const rows = useMemo<UnifiedRow[]>(() => {
    const accountEmails = new Set(accounts.map((a) => (a.email ?? "").toLowerCase()))
    const accountRows: UnifiedRow[] = accounts.map((a) => {
      const email = a.email ?? ""
      const uam = roleMap[email.toLowerCase()] ?? []
      // Prefer application (UAM) roles; fall back to the better-auth role so
      // admins still surface a badge even before any UAM role is assigned.
      const roles =
        uam.length > 0
          ? uam
          : (a.role ?? "")
              .split(",")
              .map((r) => r.trim())
              .filter(Boolean)
      return {
        kind: "account",
        id: a.id,
        email,
        name: a.name,
        status: a.banned ? "banned" : "active",
        roles,
        twoFactorEnabled: a.twoFactorEnabled,
        createdAt: a.createdAt,
        account: a,
      }
    })
    // Only show invitations that haven't been accepted yet (no live account).
    const inviteRows: UnifiedRow[] = invites
      .filter((inv) => !accountEmails.has((inv.email || "").toLowerCase()))
      .map((inv) => ({
        kind: "invite",
        id: `invite:${inv.email.toLowerCase()}`,
        email: inv.email,
        name: null,
        status: "invited",
        roles: inv.roles.map((r) => r.role_name || r.role_id),
        twoFactorEnabled: false,
        createdAt: inv.created_at,
        invite: inv,
      }))
    return [...accountRows, ...inviteRows]
  }, [accounts, invites, roleMap])

  // ── Account action callers ───────────────────────────────────────────────
  const call = useCallback(
    async (
      url: string,
      method: string,
      body?: Record<string, unknown>,
      okMsg?: string
    ): Promise<boolean> => {
      setBusy(true)
      try {
        const res = await fetch(url, {
          method,
          credentials: "include",
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        })
        if (!res.ok) {
          const b = await res.json().catch(() => ({}))
          toast.error(b?.error?.message || b?.message || `Action failed (${res.status})`)
          return false
        }
        if (okMsg) toast.success(okMsg)
        await fetchAll()
        return true
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Action failed")
        return false
      } finally {
        setBusy(false)
      }
    },
    [fetchAll]
  )

  const submitBan = useCallback(async () => {
    if (!banTarget) return
    if (!banReason.trim()) {
      toast.error("A reason is required")
      return
    }
    const body: Record<string, unknown> = { banReason: banReason.trim() }
    const hrs = Number(banExpiresHours)
    if (banExpiresHours && Number.isFinite(hrs) && hrs > 0) {
      body.banExpiresIn = Math.round(hrs * 3600)
    }
    const ok = await call(
      `/admin/auth/users/${banTarget.id}/ban`,
      "POST",
      body,
      "Access revoked"
    )
    if (ok) {
      setBanTarget(null)
      setBanReason("")
      setBanExpiresHours("")
    }
  }, [banTarget, banReason, banExpiresHours, call])

  const submitPassword = useCallback(async () => {
    if (!pwTarget) return
    if (pwValue.length < 8) {
      toast.error("Password must be at least 8 characters")
      return
    }
    const ok = await call(
      `/admin/auth/users/${pwTarget.id}/password`,
      "POST",
      { newPassword: pwValue },
      "Password reset"
    )
    if (ok) {
      setPwTarget(null)
      setPwValue("")
    }
  }, [pwTarget, pwValue, call])

  const runConfirm = useCallback(async () => {
    if (!confirm) return
    const { kind, user } = confirm
    if (kind === "unban") {
      await call(`/admin/auth/users/${user.id}/unban`, "POST", {}, "User unbanned")
    } else if (kind === "revoke-sessions") {
      await call(
        `/admin/auth/users/${user.id}/sessions/revoke`,
        "POST",
        {},
        "Sessions revoked"
      )
    } else if (kind === "delete") {
      const ok = await call(
        `/admin/auth/users/${user.id}`,
        "DELETE",
        undefined,
        "User deleted"
      )
      // Self-delete: the account is gone + its JWT is now revoked server-side,
      // so log out immediately rather than leaving a dead session on screen.
      if (
        ok &&
        currentEmail &&
        (user.email ?? "").toLowerCase() === currentEmail.toLowerCase()
      ) {
        window.location.href = "/app/login"
        return
      }
    }
    setConfirm(null)
  }, [confirm, call, currentEmail])

  const impersonate = useCallback(async (user: AuthUser) => {
    setBusy(true)
    try {
      // Sentinel-authorized start (the same /admin/auth/* wrapper the plugin
      // uses); sets the impersonation better-auth cookie on the response.
      const res = await fetch(`/admin/auth/users/${user.id}/impersonate`, {
        method: "POST",
        credentials: "include",
      })
      if (!res.ok) {
        const b = await res.json().catch(() => ({}))
        toast.error(
          b?.error?.message || b?.message || `Impersonation failed (${res.status})`
        )
        return
      }
      // Bridge the impersonation cookie into a Medusa session so /admin/*
      // resolves AS the target, then hard-reload to re-bootstrap the app.
      const bridge = await fetch("/auth/session/token", { credentials: "include" })
      if (!bridge.ok) throw new Error("Failed to bridge the impersonated session")
      const { token } = (await bridge.json()) as { token: string }
      await fetch("/auth/session", {
        method: "POST",
        credentials: "include",
        headers: { Authorization: `Bearer ${token}` },
      })
      window.location.assign("/app")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impersonation failed")
    } finally {
      setBusy(false)
    }
  }, [])

  const revokeInvite = useCallback(async () => {
    if (!revokeInviteEmail) return
    setBusy(true)
    try {
      const res = await fetch(
        `/admin/invite-roles?email=${encodeURIComponent(revokeInviteEmail)}`,
        { method: "DELETE", credentials: "include" }
      )
      if (!res.ok) {
        const b = await res.json().catch(() => ({}))
        toast.error(b?.message || "Failed to revoke invitation")
        return
      }
      toast.success("Invitation revoked")
      await fetchAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to revoke invitation")
    } finally {
      setBusy(false)
      setRevokeInviteEmail(null)
    }
  }, [revokeInviteEmail, fetchAll])

  // ── Invite drawer ────────────────────────────────────────────────────────
  const resetInvite = useCallback(() => {
    setInviteEmail("")
    setInviteDepartment("")
    setInviteManager("")
    setInviteRoleIds(new Set())
    setInviteScope(EMPTY_INVITE_SCOPE)
  }, [])

  const closeInvite = useCallback(() => {
    setInviteOpen(false)
    setPendingInviteUrl(null)
    setInviteCopied(false)
    resetInvite()
  }, [resetInvite])

  const submitInvite = useCallback(async () => {
    if (!inviteEmail.trim()) {
      toast.error("Email is required")
      return
    }
    if (inviteRoleIds.size === 0) {
      toast.error("Select at least one role")
      return
    }
    setInviting(true)
    try {
      const res = await fetch("/admin/invite-roles", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim().toLowerCase(),
          role_ids: Array.from(inviteRoleIds),
          department: inviteDepartment.trim() || undefined,
          reporting_manager: inviteManager.trim() || undefined,
          // WMS: a role (and areas) in a Project; none = a sign-in only.
          tenancy: inviteScope.role ? inviteScope : undefined,
        }),
      })
      if (!res.ok) {
        const b = await res.json().catch(() => ({}))
        toast.error(b?.message || b?.errors?.[0]?.message || "Failed to send invite")
        return
      }
      const data = await res.json()
      await fetchAll()
      if (data.roles_assigned) {
        toast.success(`Roles assigned to existing user (${data.assigned_count} role(s))`)
        closeInvite()
      } else if (data.email_sent === false && data.invite?.token) {
        // Email delivery failed — surface the copyable link instead.
        setPendingInviteUrl(buildInviteUrl(data.invite.token))
      } else if (data.email_sent) {
        toast.success("Invitation sent")
        closeInvite()
      } else {
        toast.error(data.email_error || "Failed to send invitation email")
        closeInvite()
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to send invite")
    } finally {
      setInviting(false)
    }
  }, [
    inviteEmail,
    inviteRoleIds,
    inviteDepartment,
    inviteManager,
    inviteScope,
    fetchAll,
    closeInvite,
  ])

  const copyInviteLink = useCallback(async () => {
    if (!pendingInviteUrl) return
    try {
      await navigator.clipboard.writeText(pendingInviteUrl)
      setInviteCopied(true)
      setTimeout(() => setInviteCopied(false), 2000)
    } catch {
      toast.error("Copy failed — please select the link text manually")
    }
  }, [pendingInviteUrl])

  // ── Columns ───────────────────────────────────────────────────────────
  const columns = useMemo(
    () => [
      columnHelper.accessor("email", {
        header: "Person",
        cell: ({ row }) => {
          const r = row.original
          return (
            <div className="flex items-center gap-3">
              <div className="bg-ui-bg-component text-ui-fg-subtle flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium">
                {initials(r.name || r.email)}
              </div>
              <div className="min-w-0">
                <Text className="truncate text-sm font-medium">
                  {r.name || r.email}
                </Text>
                <Text className="text-ui-fg-subtle truncate text-xs">{r.email}</Text>
              </div>
            </div>
          )
        },
      }),
      columnHelper.accessor("status", {
        header: "Status",
        cell: ({ getValue }) => {
          const s = getValue()
          if (s === "banned") return <Badge color="red" size="small">Banned</Badge>
          if (s === "invited") return <Badge color="orange" size="small">Invited</Badge>
          return <Badge color="green" size="small">Active</Badge>
        },
      }),
      columnHelper.accessor("roles", {
        header: "Roles",
        cell: ({ getValue }) => {
          const roles = getValue()
          if (!roles.length) return <Text className="text-ui-fg-muted text-sm">—</Text>
          return (
            <div className="flex flex-wrap gap-1">
              {roles.map((r) => (
                <Badge
                  key={r}
                  color={r.toLowerCase().includes("admin") ? "purple" : "grey"}
                  size="small"
                >
                  {r}
                </Badge>
              ))}
            </div>
          )
        },
      }),
      columnHelper.accessor("twoFactorEnabled", {
        header: "2FA",
        cell: ({ row }) =>
          row.original.kind === "account" && row.original.twoFactorEnabled ? (
            <Badge color="blue" size="small">On</Badge>
          ) : (
            <Text className="text-ui-fg-muted text-sm">—</Text>
          ),
      }),
      columnHelper.accessor("createdAt", {
        header: "Created",
        cell: ({ getValue }) => (
          <Text className="text-ui-fg-subtle text-xs">
            {new Date(getValue()).toLocaleDateString()}
          </Text>
        ),
      }),
      columnHelper.display({
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const r = row.original
          // Invitation rows: revoke only.
          if (r.kind === "invite") {
            return (
              <div
                className="flex items-center justify-end"
                onClick={(e) => e.stopPropagation()}
              >
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => setRevokeInviteEmail(r.email)}
                >
                  Revoke invite
                </Button>
              </div>
            )
          }
          const u = r.account
          return (
            <div
              className="flex items-center justify-end gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {u.banned ? (
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => setConfirm({ kind: "unban", user: u })}
                >
                  Unban
                </Button>
              ) : (
                <Button
                  variant="danger"
                  size="small"
                  onClick={() => {
                    setBanTarget(u)
                    setBanReason("")
                    setBanExpiresHours("")
                  }}
                >
                  Revoke
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenu.Trigger asChild>
                  <IconButton variant="transparent" size="small">
                    <EllipsisHorizontal />
                  </IconButton>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="end">
                  <DropdownMenu.Item
                    onClick={() => {
                      setPwTarget(u)
                      setPwValue("")
                    }}
                  >
                    <Key className="mr-2" />
                    Reset password
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    onClick={() => setConfirm({ kind: "revoke-sessions", user: u })}
                  >
                    <ArrowPath className="mr-2" />
                    Revoke sessions
                  </DropdownMenu.Item>
                  {u.banned && (
                    <DropdownMenu.Item
                      onClick={() => setConfirm({ kind: "unban", user: u })}
                    >
                      <MinusCircle className="mr-2" />
                      Unban
                    </DropdownMenu.Item>
                  )}
                  <DropdownMenu.Separator />
                  {(() => {
                    const reason = impersonationBlockedReason(u, currentEmail)
                    return reason ? (
                      <DropdownMenu.Item
                        disabled
                        className="text-ui-fg-disabled"
                        onClick={(e) => e.preventDefault()}
                      >
                        <User className="mr-2" />
                        <span className="flex flex-col">
                          <span>Impersonate</span>
                          <span className="text-ui-fg-muted txt-compact-xsmall">
                            {reason}
                          </span>
                        </span>
                      </DropdownMenu.Item>
                    ) : (
                      <DropdownMenu.Item onClick={() => impersonate(u)}>
                        <User className="mr-2" />
                        Impersonate
                      </DropdownMenu.Item>
                    )
                  })()}
                  <DropdownMenu.Separator />
                  <DropdownMenu.Item
                    onClick={() => setConfirm({ kind: "delete", user: u })}
                  >
                    <Trash className="mr-2" />
                    Delete
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu>
            </div>
          )
        },
      }),
    ],
    [currentEmail, impersonate]
  )

  // ── Client-side search/filter/sort/paginate ──────────────────────────────
  const filteredRows = useMemo(() => {
    let result = [...rows]
    if (search.trim()) {
      const t = search.toLowerCase()
      result = result.filter(
        (r) =>
          r.email.toLowerCase().includes(t) ||
          (r.name ?? "").toLowerCase().includes(t) ||
          r.roles.some((role) => role.toLowerCase().includes(t))
      )
    }
    for (const [field, value] of Object.entries(filtering)) {
      if (value == null || value === "") continue
      const v = String(value).toLowerCase()
      result = result.filter((r) => {
        if (field === "status") return r.status === v
        if (field === "email") return r.email.toLowerCase().includes(v)
        return true
      })
    }
    if (sorting) {
      const { id, desc } = sorting
      result.sort((a, b) => {
        const av = String((a as unknown as Record<string, unknown>)[id] ?? "")
        const bv = String((b as unknown as Record<string, unknown>)[id] ?? "")
        const cmp = av.localeCompare(bv, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [rows, search, filtering, sorting])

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
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    // Only accounts have a detail page; invitation rows aren't navigable.
    onRowClick: (_event, row) => {
      if (row.kind === "account") navigate(`/settings/access/users/${row.id}`)
    },
  })

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <Container className="divide-y p-0">
      <Toaster />
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Users</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Identity, roles, sessions and access for every account — plus pending
            invitations, in one place.
          </Text>
        </div>
        <Button onClick={() => setInviteOpen(true)}>
          <PlusMini />
          Invite user
        </Button>
      </div>

      {error ? (
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Text className="text-ui-fg-error mb-2">{error}</Text>
          <Button variant="secondary" onClick={fetchAll}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={FILTER_DEFINITIONS}
            searchField="email"
            searchPlaceholder="Search users & invitations..."
            savedViewsKey="access-users-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}

      {/* ── Revoke / ban drawer ─────────────────────────────────────────── */}
      <Drawer open={!!banTarget} onOpenChange={(o) => !o && setBanTarget(null)}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Revoke access — {banTarget?.name || banTarget?.email}</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-4">
            <Text className="text-ui-fg-subtle text-sm">
              This bans the account and ends its active sessions immediately. The
              reason is recorded on the audit trail.
            </Text>
            <div>
              <Label>
                Reason <span className="text-ui-fg-error">*</span>
              </Label>
              <Textarea
                className="mt-1"
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Why is access being revoked?"
                rows={3}
              />
            </div>
            <div>
              <Label>Ban expires in (hours)</Label>
              <Input
                className="mt-1"
                type="number"
                min="0"
                value={banExpiresHours}
                onChange={(e) => setBanExpiresHours(e.target.value)}
                placeholder="Blank = permanent"
              />
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setBanTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={submitBan} disabled={busy}>
              {busy ? "Revoking…" : "Revoke access"}
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* ── Reset password drawer ───────────────────────────────────────── */}
      <Drawer open={!!pwTarget} onOpenChange={(o) => !o && setPwTarget(null)}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Reset password — {pwTarget?.name || pwTarget?.email}</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-4">
            <div>
              <Label>New password</Label>
              <Input
                className="mt-1"
                type="password"
                value={pwValue}
                onChange={(e) => setPwValue(e.target.value)}
                placeholder="Min. 8 characters"
              />
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setPwTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submitPassword} disabled={busy}>
              {busy ? "Saving…" : "Reset password"}
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* ── Invite user drawer ──────────────────────────────────────────── */}
      <Drawer open={inviteOpen} onOpenChange={(o) => (o ? setInviteOpen(true) : closeInvite())}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>
              {pendingInviteUrl ? "Share invite link" : "Invite user"}
            </Drawer.Title>
          </Drawer.Header>
          {pendingInviteUrl ? (
            <>
              <Drawer.Body className="space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-900/20">
                  <Text className="font-medium text-amber-800 dark:text-amber-200">
                    Email delivery failed
                  </Text>
                  <Text className="mt-1 text-sm text-amber-700 dark:text-amber-300">
                    The invitation was created but the email could not be sent. Copy
                    the link below and share it with the invitee manually.
                  </Text>
                </div>
                <div>
                  <Label>Invite link</Label>
                  <div className="mt-2 flex gap-2">
                    <Input
                      className="font-mono text-xs"
                      value={pendingInviteUrl}
                      readOnly
                      onClick={(e) => (e.target as HTMLInputElement).select()}
                    />
                    <Button variant="secondary" onClick={copyInviteLink}>
                      {inviteCopied ? "Copied!" : "Copy"}
                    </Button>
                  </div>
                </div>
              </Drawer.Body>
              <Drawer.Footer>
                <Button className="w-full" onClick={closeInvite}>
                  Done
                </Button>
              </Drawer.Footer>
            </>
          ) : (
            <>
              <Drawer.Body className="space-y-4">
                <div>
                  <Label>
                    Email <span className="text-ui-fg-error">*</span>
                  </Label>
                  <Input
                    className="mt-2"
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="user@company.com"
                  />
                </div>
                <div>
                  <Label>
                    Roles <span className="text-ui-fg-error">*</span>
                  </Label>
                  <Text className="text-ui-fg-subtle mb-2 text-xs">
                    Pre-assigned when the user accepts the invitation.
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
                            checked={inviteRoleIds.has(role.id)}
                            onCheckedChange={(checked) =>
                              setInviteRoleIds((prev) => {
                                const next = new Set(prev)
                                if (checked) next.add(role.id)
                                else next.delete(role.id)
                                return next
                              })
                            }
                          />
                          <span className="text-sm">{role.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                <InviteScopeFields value={inviteScope} onChange={setInviteScope} />
                <div>
                  <Label>Department</Label>
                  <Input
                    className="mt-2"
                    value={inviteDepartment}
                    onChange={(e) => setInviteDepartment(e.target.value)}
                    placeholder="e.g., procurement, finance"
                  />
                </div>
                <div>
                  <Label>Reporting manager</Label>
                  <Input
                    className="mt-2"
                    value={inviteManager}
                    onChange={(e) => setInviteManager(e.target.value)}
                    placeholder="e.g., manager@company.com"
                  />
                </div>
              </Drawer.Body>
              <Drawer.Footer>
                <Button variant="secondary" onClick={closeInvite} disabled={inviting}>
                  Cancel
                </Button>
                <Button onClick={submitInvite} disabled={inviting}>
                  {inviting ? "Sending…" : "Send invite"}
                </Button>
              </Drawer.Footer>
            </>
          )}
        </Drawer.Content>
      </Drawer>

      {/* ── Confirmations (unban / revoke sessions / delete / revoke invite) ── */}
      <Prompt open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>
              {confirm?.kind === "unban" && "Unban user"}
              {confirm?.kind === "revoke-sessions" && "Revoke all sessions"}
              {confirm?.kind === "delete" && "Delete user"}
            </Prompt.Title>
            <Prompt.Description>
              {confirm?.kind === "unban" &&
                `Restore access for ${confirm?.user.name || confirm?.user.email}?`}
              {confirm?.kind === "revoke-sessions" &&
                `Sign ${confirm?.user.name || confirm?.user.email} out of all active sessions immediately?`}
              {confirm?.kind === "delete" &&
                `Permanently delete ${confirm?.user.name || confirm?.user.email}? This cannot be undone.`}
            </Prompt.Description>
          </Prompt.Header>
          <Prompt.Footer>
            <Prompt.Cancel disabled={busy}>Cancel</Prompt.Cancel>
            <Prompt.Action onClick={runConfirm} disabled={busy}>
              {busy ? "Working…" : "Confirm"}
            </Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>

      <Prompt
        open={!!revokeInviteEmail}
        onOpenChange={(o) => !o && setRevokeInviteEmail(null)}
      >
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>Revoke invitation</Prompt.Title>
            <Prompt.Description>
              Revoke all pre-assignments for <strong>{revokeInviteEmail}</strong>?
              This cannot be undone.
            </Prompt.Description>
          </Prompt.Header>
          <Prompt.Footer>
            <Prompt.Cancel disabled={busy}>Cancel</Prompt.Cancel>
            <Prompt.Action onClick={revokeInvite} disabled={busy}>
              {busy ? "Revoking…" : "Revoke"}
            </Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>
    </Container>
  )
}

// NO `defineRouteConfig` — the canonical "Users" list is now the better-auth
// plugin's `settings/auth/users` page (on cortex-core), which this app enriches
// via the Users console provider seam (see `admin/users-console-provider-init`).
// This route stays reachable by URL and its `[id]` child remains the identity
// detail the plugin list links to, but it no longer contributes a nav entry.
// (FEAT-CORTEX-UI-16072026-012 — console to core.)

const UsersPageGated = () => (
  <ModuleGate resource="role" label="Users">
    <UsersPage />
  </ModuleGate>
)

export default UsersPageGated
