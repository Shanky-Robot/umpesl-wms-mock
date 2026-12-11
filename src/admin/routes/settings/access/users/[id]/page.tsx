import {
  Container,
  Heading,
  Text,
  Badge,
  Button,
  IconButton,
  DropdownMenu,
  Drawer,
  Prompt,
  Input,
  Label,
  Textarea,
  Select,
  Tabs,
  toast,
  Toaster,
} from "@medusajs/ui"
import {
  ArrowLeft,
  EllipsisHorizontal,
  Key,
  ArrowPath,
  Trash,
  ComputerDesktop,
} from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { APP_FEATURES } from "../../../../../lib/app-features"

// ── Types ──────────────────────────────────────────────────────────────────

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
  updatedAt: string
}

interface AuthSession {
  id: string
  ipAddress?: string | null
  userAgent?: string | null
  createdAt?: string | null
  expiresAt?: string | null
  impersonatedBy?: string | null
}

interface UamRole {
  id: string
  name: string
  seniority_level?: string | null
  approval_limit?: number | null
  can_approve_cross_department?: boolean
  can_approve_high_risk?: boolean
  is_system_role?: boolean
}

interface AuditLog {
  id: string
  user_id: string
  action: string
  http_method: string
  entity_type: string | null
  entity_id: string | null
  request_body: Record<string, unknown> | null
  response_status: number | null
  created_at: string
}

// ── Helpers ────────────────────────────────────────────────────────────────

const initials = (u: AuthUser | null): string => {
  const src = (u?.name || u?.email || "?").trim()
  const parts = src.split(/[\s@._-]+/).filter(Boolean)
  return (parts[0]?.[0] ?? "?").toUpperCase() + (parts[1]?.[0] ?? "").toUpperCase()
}

const fmt = (d?: string | null): string => (d ? new Date(d).toLocaleString() : "—")

const deviceLabel = (ua?: string | null): string => {
  if (!ua) return "Unknown device"
  const browser = /Edg/.test(ua)
    ? "Edge"
    : /Chrome/.test(ua)
      ? "Chrome"
      : /Firefox/.test(ua)
        ? "Firefox"
        : /Safari/.test(ua)
          ? "Safari"
          : "Browser"
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Mac OS/.test(ua)
      ? "macOS"
      : /Linux/.test(ua)
        ? "Linux"
        : /Android/.test(ua)
          ? "Android"
          : /iPhone|iPad/.test(ua)
            ? "iOS"
            : ""
  return os ? `${browser} · ${os}` : browser
}

const fmtCurrencyINR = (v?: number | null): string =>
  v == null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(v)

/** Colour + verb for an audit event, keyed off the action string. */
const auditStyle = (
  action: string
): { color: "red" | "purple" | "blue" | "orange" | "green" | "grey"; verb: string } => {
  const a = action.toLowerCase()
  if (a.includes("/ban")) return { color: "red", verb: "Access revoked" }
  if (a.includes("/unban")) return { color: "green", verb: "Access restored" }
  if (a.includes("impersonate")) return { color: "purple", verb: "Impersonation" }
  if (a.includes("/password")) return { color: "orange", verb: "Password reset" }
  if (a.includes("/sessions/revoke")) return { color: "blue", verb: "Sessions revoked" }
  if (a.includes("/role")) return { color: "blue", verb: "Role change" }
  return { color: "grey", verb: action }
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-start justify-between gap-4 py-2">
    <Text className="text-ui-fg-subtle text-sm">{label}</Text>
    <div className="text-right text-sm">{children}</div>
  </div>
)

const IdentityDetailPage = () => {
  const { id } = useParams()
  const navigate = useNavigate()

  const [user, setUser] = useState<AuthUser | null>(null)
  const [sessions, setSessions] = useState<AuthSession[]>([])
  const [roles, setRoles] = useState<UamRole[] | null>(null)
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])
  const [medusaUserId, setMedusaUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState("overview")

  const [banOpen, setBanOpen] = useState(false)
  const [banReason, setBanReason] = useState("")
  const [banExpiresHours, setBanExpiresHours] = useState("")
  const [pwOpen, setPwOpen] = useState(false)
  const [pwValue, setPwValue] = useState("")
  const [confirm, setConfirm] = useState<"unban" | "revoke-sessions" | "delete" | null>(
    null
  )

  // Role assignment state (folded in from the retired standalone "User Roles").
  const [availableRoles, setAvailableRoles] = useState<{ id: string; name: string }[]>([])
  const [assignOpen, setAssignOpen] = useState(false)
  const [assignRoleId, setAssignRoleId] = useState("")
  const [assignApprovalLimit, setAssignApprovalLimit] = useState("")
  const [assignDepartment, setAssignDepartment] = useState("")
  const [revokeRoleTarget, setRevokeRoleTarget] = useState<UamRole | null>(null)

  const fetchAll = useCallback(async () => {
    if (!id) return
    setLoading(true)
    setError(null)
    try {
      const [uRes, sRes, aRes] = await Promise.all([
        fetch(`/admin/auth/users/${id}`, { credentials: "include" }),
        fetch(`/admin/auth/users/${id}/sessions`, { credentials: "include" }),
        fetch(`/admin/audit/entities/auth_user/${id}?limit=50`, {
          credentials: "include",
        }),
      ])
      if (!uRes.ok) throw new Error(`User request failed (${uRes.status})`)
      const u = await uRes.json()
      setUser((u.user ?? u) as AuthUser)
      if (sRes.ok) setSessions(((await sRes.json()).sessions ?? []) as AuthSession[])
      if (aRes.ok) setAuditLogs(((await aRes.json()).logs ?? []) as AuditLog[])
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load user")
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  // Map the better-auth identity to its Medusa user (by email) → UAM roles.
  useEffect(() => {
    if (!user?.email) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch("/admin/users?limit=1000", { credentials: "include" })
        if (!res.ok) {
          if (!cancelled) setRoles([])
          return
        }
        const list = (await res.json()).users ?? []
        const match = list.find(
          (m: { id: string; email: string }) =>
            m.email?.toLowerCase() === user.email.toLowerCase()
        )
        if (!match) {
          if (!cancelled) {
            setMedusaUserId(null)
            setRoles([])
          }
          return
        }
        if (!cancelled) setMedusaUserId(match.id)
        const rRes = await fetch(`/admin/users/${match.id}/roles`, {
          credentials: "include",
        })
        const rd = rRes.ok ? await rRes.json() : { roles: [] }
        if (!cancelled) setRoles((rd.roles ?? []) as UamRole[])
      } catch {
        if (!cancelled) setRoles([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [user?.email])

  // Load the active role catalogue once for the assign picker.
  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/admin/roles?limit=100&is_active=true", {
          credentials: "include",
        })
        if (!res.ok) return
        const data = await res.json()
        setAvailableRoles(
          ((data.data ?? []) as { id: string; name: string }[]).map((r) => ({
            id: r.id,
            name: r.name,
          }))
        )
      } catch {
        // ignore — the picker shows an empty state
      }
    })()
  }, [])

  // Re-fetch this person's UAM roles after an assignment change.
  const reloadRoles = useCallback(async () => {
    if (!medusaUserId) return
    try {
      const res = await fetch(`/admin/users/${medusaUserId}/roles`, {
        credentials: "include",
      })
      const data = res.ok ? await res.json() : { roles: [] }
      setRoles((data.roles ?? []) as UamRole[])
    } catch {
      // keep the current list on a transient failure
    }
  }, [medusaUserId])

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
        return true
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Action failed")
        return false
      } finally {
        setBusy(false)
      }
    },
    []
  )

  const submitBan = useCallback(async () => {
    if (!user) return
    if (!banReason.trim()) {
      toast.error("A reason is required")
      return
    }
    const body: Record<string, unknown> = { banReason: banReason.trim() }
    const hrs = Number(banExpiresHours)
    if (banExpiresHours && Number.isFinite(hrs) && hrs > 0)
      body.banExpiresIn = Math.round(hrs * 3600)
    if (await call(`/admin/auth/users/${user.id}/ban`, "POST", body, "Access revoked")) {
      setBanOpen(false)
      setBanReason("")
      setBanExpiresHours("")
      fetchAll()
    }
  }, [user, banReason, banExpiresHours, call, fetchAll])

  const submitPassword = useCallback(async () => {
    if (!user) return
    if (pwValue.length < 8) {
      toast.error("Password must be at least 8 characters")
      return
    }
    if (
      await call(
        `/admin/auth/users/${user.id}/password`,
        "POST",
        { newPassword: pwValue },
        "Password reset"
      )
    ) {
      setPwOpen(false)
      setPwValue("")
    }
  }, [user, pwValue, call])

  const runConfirm = useCallback(async () => {
    if (!user || !confirm) return
    if (confirm === "unban") {
      if (await call(`/admin/auth/users/${user.id}/unban`, "POST", {}, "User unbanned"))
        fetchAll()
    } else if (confirm === "revoke-sessions") {
      if (
        await call(
          `/admin/auth/users/${user.id}/sessions/revoke`,
          "POST",
          {},
          "Sessions revoked"
        )
      )
        fetchAll()
    } else if (confirm === "delete") {
      if (await call(`/admin/auth/users/${user.id}`, "DELETE", undefined, "User deleted"))
        navigate("/settings/access/users")
    }
    setConfirm(null)
  }, [user, confirm, call, fetchAll, navigate])

  const submitAssignRole = useCallback(async () => {
    if (!medusaUserId) {
      toast.error("No linked platform user for this identity")
      return
    }
    if (!assignRoleId) {
      toast.error("Select a role")
      return
    }
    const body: Record<string, unknown> = { user_id: medusaUserId }
    if (assignApprovalLimit && Number.isFinite(Number(assignApprovalLimit))) {
      body.custom_approval_limit = Number(assignApprovalLimit)
    }
    if (assignDepartment.trim()) body.department_override = assignDepartment.trim()
    if (await call(`/admin/roles/${assignRoleId}/users`, "POST", body, "Role assigned")) {
      setAssignOpen(false)
      setAssignRoleId("")
      setAssignApprovalLimit("")
      setAssignDepartment("")
      await reloadRoles()
    }
  }, [
    medusaUserId,
    assignRoleId,
    assignApprovalLimit,
    assignDepartment,
    call,
    reloadRoles,
  ])

  const submitRevokeRole = useCallback(async () => {
    if (!medusaUserId || !revokeRoleTarget) return
    if (
      await call(
        `/admin/roles/${revokeRoleTarget.id}/users`,
        "DELETE",
        { user_id: medusaUserId },
        "Role removed"
      )
    ) {
      setRevokeRoleTarget(null)
      await reloadRoles()
    }
  }, [medusaUserId, revokeRoleTarget, call, reloadRoles])

  const assignableRoles = useMemo(() => {
    const assigned = new Set((roles ?? []).map((r) => r.id))
    return availableRoles.filter((r) => !assigned.has(r.id))
  }, [availableRoles, roles])

  const banExpiryText = useMemo(() => {
    if (!user?.banned) return null
    return user.banExpires ? `until ${fmt(user.banExpires)}` : "Permanent"
  }, [user])

  if (loading) {
    return (
      <Container className="p-6">
        <Text className="text-ui-fg-subtle">Loading…</Text>
      </Container>
    )
  }
  if (error || !user) {
    return (
      <Container className="flex flex-col items-center gap-3 p-10">
        <Text className="text-ui-fg-error">{error || "User not found"}</Text>
        <Button variant="secondary" onClick={() => navigate("/settings/access/users")}>
          Back to Users
        </Button>
      </Container>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <Toaster />

      {/* Header */}
      <Container className="p-0">
        <div className="flex items-start justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <IconButton
              variant="transparent"
              onClick={() => navigate("/settings/access/users")}
            >
              <ArrowLeft />
            </IconButton>
            <div className="bg-ui-bg-component text-ui-fg-subtle flex h-11 w-11 items-center justify-center rounded-full text-sm font-medium">
              {initials(user)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <Heading level="h1">{user.name || user.email}</Heading>
                {user.banned ? (
                  <Badge color="red" size="small">
                    Banned
                  </Badge>
                ) : (
                  <Badge color="green" size="small">
                    Active
                  </Badge>
                )}
                {user.twoFactorEnabled && (
                  <Badge color="blue" size="small">
                    2FA on
                  </Badge>
                )}
              </div>
              <Text className="text-ui-fg-subtle text-sm">
                {user.email}
                {user.emailVerified ? " · verified" : " · unverified"}
              </Text>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {user.banned ? (
              <Button variant="secondary" onClick={() => setConfirm("unban")} disabled={busy}>
                Unban
              </Button>
            ) : (
              <Button variant="danger" onClick={() => setBanOpen(true)} disabled={busy}>
                Revoke access
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenu.Trigger asChild>
                <IconButton variant="transparent">
                  <EllipsisHorizontal />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item onClick={() => setPwOpen(true)}>
                  <Key className="mr-2" />
                  Reset password
                </DropdownMenu.Item>
                <DropdownMenu.Item onClick={() => setConfirm("revoke-sessions")}>
                  <ArrowPath className="mr-2" />
                  Revoke all sessions
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item onClick={() => setConfirm("delete")}>
                  <Trash className="mr-2" />
                  Delete identity
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          </div>
        </div>
      </Container>

      <Tabs value={tab} onValueChange={setTab}>
        <Container className="p-0">
          <div className="px-6 pt-2">
            <Tabs.List>
              <Tabs.Trigger value="overview">Overview</Tabs.Trigger>
              <Tabs.Trigger value="roles">Roles &amp; access</Tabs.Trigger>
              <Tabs.Trigger value="sessions">Sessions ({sessions.length})</Tabs.Trigger>
              <Tabs.Trigger value="audit">Audit ({auditLogs.length})</Tabs.Trigger>
            </Tabs.List>
          </div>

          {/* Overview */}
          <Tabs.Content value="overview">
            <div className="divide-y px-6 py-2">
              <Row label="Full name">{user.name || "—"}</Row>
              <Row label="Email">
                {user.email}{" "}
                <Badge color={user.emailVerified ? "green" : "grey"} size="2xsmall">
                  {user.emailVerified ? "verified" : "unverified"}
                </Badge>
              </Row>
              <Row label="Account status">
                {user.banned ? (
                  <div>
                    <Badge color="red" size="small">
                      Banned
                    </Badge>
                    <Text className="text-ui-fg-subtle mt-1 text-xs">
                      {user.banReason || "No reason recorded"} · {banExpiryText}
                    </Text>
                  </div>
                ) : (
                  <Badge color="green" size="small">
                    Active
                  </Badge>
                )}
              </Row>
              <Row label="better-auth role">
                {user.role ? (
                  <div className="flex flex-wrap justify-end gap-1">
                    {user.role.split(",").map((r) => (
                      <Badge
                        key={r}
                        color={r.trim().toLowerCase().includes("admin") ? "purple" : "grey"}
                        size="2xsmall"
                      >
                        {r.trim()}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  "—"
                )}
              </Row>
              <Row label="Two-factor">
                {user.twoFactorEnabled ? "Enabled" : "Not enrolled"}
              </Row>
              <Row label="Created">{fmt(user.createdAt)}</Row>
              <Row label="Last updated">{fmt(user.updatedAt)}</Row>
            </div>
          </Tabs.Content>

          {/* Roles & access */}
          <Tabs.Content value="roles">
            <div className="flex flex-col gap-3 px-6 py-4">
              <div className="flex items-center justify-between">
                <Text className="text-ui-fg-subtle text-sm">
                  UAM/Cerbos roles applied to this person.
                </Text>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={!medusaUserId || busy}
                  onClick={() => {
                    setAssignRoleId("")
                    setAssignApprovalLimit("")
                    setAssignDepartment("")
                    setAssignOpen(true)
                  }}
                >
                  Assign role
                </Button>
              </div>
              {roles === null ? (
                <Text className="text-ui-fg-subtle text-sm">Loading roles…</Text>
              ) : roles.length === 0 ? (
                <Text className="text-ui-fg-subtle text-sm">
                  {medusaUserId
                    ? "No roles assigned."
                    : "No linked platform user found for this identity."}
                </Text>
              ) : (
                <div className="flex flex-col gap-2">
                  {roles.map((r) => (
                    <div
                      key={r.id}
                      className="border-ui-border-base flex items-center justify-between rounded-lg border px-4 py-3"
                    >
                      <div>
                        <Text className="text-sm font-medium">{r.name}</Text>
                        <Text className="text-ui-fg-subtle text-xs">
                          {[
                            r.seniority_level,
                            APP_FEATURES.approvalLimits
                              ? `approval ${fmtCurrencyINR(r.approval_limit)}`
                              : null,
                            r.can_approve_cross_department ? "cross-dept" : null,
                            r.can_approve_high_risk ? "high-risk" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      </div>
                      <div className="flex items-center gap-2">
                        {r.is_system_role && (
                          <Badge color="blue" size="2xsmall">
                            system
                          </Badge>
                        )}
                        <IconButton
                          variant="transparent"
                          size="small"
                          disabled={busy}
                          onClick={() => setRevokeRoleTarget(r)}
                          title="Remove role"
                        >
                          <Trash className="text-ui-fg-error" />
                        </IconButton>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Tabs.Content>

          {/* Sessions */}
          <Tabs.Content value="sessions">
            <div className="flex items-center justify-between px-6 py-3">
              <Text className="text-ui-fg-subtle text-sm">
                {sessions.length} active session{sessions.length === 1 ? "" : "s"}
              </Text>
              {sessions.length > 0 && (
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => setConfirm("revoke-sessions")}
                  disabled={busy}
                >
                  Revoke all
                </Button>
              )}
            </div>
            <div className="divide-y border-t">
              {sessions.length === 0 ? (
                <div className="px-6 py-8 text-center">
                  <Text className="text-ui-fg-subtle text-sm">No active sessions.</Text>
                </div>
              ) : (
                sessions.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 px-6 py-3">
                    <ComputerDesktop className="text-ui-fg-muted" />
                    <div className="min-w-0 flex-1">
                      <Text className="text-sm">
                        {deviceLabel(s.userAgent)}
                        {s.impersonatedBy && (
                          <Badge color="purple" size="2xsmall" className="ml-2">
                            impersonated
                          </Badge>
                        )}
                      </Text>
                      <Text className="text-ui-fg-subtle text-xs">
                        {s.ipAddress || "unknown IP"} · started {fmt(s.createdAt)}
                      </Text>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Tabs.Content>

          {/* Audit */}
          <Tabs.Content value="audit">
            <div className="px-6 py-4">
              {auditLogs.length === 0 ? (
                <Text className="text-ui-fg-subtle text-sm">
                  No recorded activity for this identity.
                </Text>
              ) : (
                <ol className="flex flex-col gap-4">
                  {auditLogs.map((log) => {
                    const st = auditStyle(log.action)
                    const reason = (log.request_body?.banReason as string) || null
                    return (
                      <li
                        key={log.id}
                        className="border-ui-border-base rounded-lg border px-4 py-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge color={st.color} size="2xsmall">
                            {st.verb}
                          </Badge>
                          <Text className="text-ui-fg-subtle shrink-0 text-xs">
                            {fmt(log.created_at)}
                          </Text>
                        </div>
                        <Text className="text-ui-fg-subtle mt-1 text-xs">
                          {log.action}
                          {reason ? ` — “${reason}”` : ""}
                          {log.response_status ? ` · ${log.response_status}` : ""}
                        </Text>
                        <Text className="text-ui-fg-muted text-xs">
                          by {log.user_id?.slice(0, 16) || "system"}
                        </Text>
                      </li>
                    )
                  })}
                </ol>
              )}
              <div className="mt-4">
                <button
                  className="text-ui-fg-interactive text-xs hover:underline"
                  onClick={() => navigate("/settings/monitoring/audit")}
                >
                  Open full audit trail →
                </button>
              </div>
            </div>
          </Tabs.Content>
        </Container>
      </Tabs>

      {/* ── Revoke / ban drawer ─────────────────────────────────────────── */}
      <Drawer open={banOpen} onOpenChange={setBanOpen}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Revoke access — {user.name || user.email}</Drawer.Title>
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
            <Button variant="secondary" onClick={() => setBanOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={submitBan} disabled={busy}>
              {busy ? "Revoking…" : "Revoke access"}
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* ── Reset password drawer ───────────────────────────────────────── */}
      <Drawer open={pwOpen} onOpenChange={setPwOpen}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Reset password — {user.name || user.email}</Drawer.Title>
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
            <Button variant="secondary" onClick={() => setPwOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submitPassword} disabled={busy}>
              {busy ? "Saving…" : "Reset password"}
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* ── Confirmations ───────────────────────────────────────────────── */}
      <Prompt open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>
              {confirm === "unban" && "Unban user"}
              {confirm === "revoke-sessions" && "Revoke all sessions"}
              {confirm === "delete" && "Delete identity"}
            </Prompt.Title>
            <Prompt.Description>
              {confirm === "unban" && `Restore access for ${user.name || user.email}?`}
              {confirm === "revoke-sessions" &&
                `Sign ${user.name || user.email} out of all active sessions immediately?`}
              {confirm === "delete" &&
                `Permanently delete ${user.name || user.email}? This cannot be undone.`}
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

      {/* ── Assign role drawer ──────────────────────────────────────────── */}
      <Drawer open={assignOpen} onOpenChange={setAssignOpen}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Assign role — {user.name || user.email}</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-4">
            <div>
              <Label>
                Role <span className="text-ui-fg-error">*</span>
              </Label>
              {assignableRoles.length === 0 ? (
                <Text className="text-ui-fg-subtle mt-2 text-sm">
                  Every active role is already assigned.
                </Text>
              ) : (
                <Select value={assignRoleId} onValueChange={setAssignRoleId}>
                  <Select.Trigger className="mt-2">
                    <Select.Value placeholder="Select a role" />
                  </Select.Trigger>
                  <Select.Content>
                    {assignableRoles.map((r) => (
                      <Select.Item key={r.id} value={r.id}>
                        {r.name}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              )}
            </div>
            {APP_FEATURES.approvalLimits && (
            <div>
              <Label>Custom approval limit (INR)</Label>
              <Input
                className="mt-2"
                type="number"
                min="0"
                value={assignApprovalLimit}
                onChange={(e) => setAssignApprovalLimit(e.target.value)}
                placeholder="Override the role's default limit"
              />
              <Text className="text-ui-fg-subtle mt-1 text-xs">
                Leave empty to use the role&apos;s default limit.
              </Text>
            </div>
            )}
            <div>
              <Label>Department override</Label>
              <Input
                className="mt-2"
                value={assignDepartment}
                onChange={(e) => setAssignDepartment(e.target.value)}
                placeholder="e.g., procurement, finance"
              />
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setAssignOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={submitAssignRole}
              disabled={busy || !assignRoleId || assignableRoles.length === 0}
            >
              {busy ? "Assigning…" : "Assign role"}
            </Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      {/* ── Revoke role confirmation ────────────────────────────────────── */}
      <Prompt
        open={!!revokeRoleTarget}
        onOpenChange={(o) => !o && setRevokeRoleTarget(null)}
      >
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>Remove role</Prompt.Title>
            <Prompt.Description>
              Remove the “{revokeRoleTarget?.name}” role from{" "}
              {user.name || user.email}? Their access derived from this role is
              revoked immediately.
            </Prompt.Description>
          </Prompt.Header>
          <Prompt.Footer>
            <Prompt.Cancel disabled={busy}>Cancel</Prompt.Cancel>
            <Prompt.Action onClick={submitRevokeRole} disabled={busy}>
              {busy ? "Removing…" : "Remove role"}
            </Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>
    </div>
  )
}

export default IdentityDetailPage
