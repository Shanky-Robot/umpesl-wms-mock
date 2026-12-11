import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  Select,
  Text,
  createDataTableColumnHelper,
  toast,
} from "@medusajs/ui"
import { useCallback, useEffect, useState } from "react"

import { AreasSummary } from "../../../components/wms/areas-summary"
import { ProjectSwitcher } from "../../../components/wms/project-switcher"
import { RoleScopeFields, type RoleScopeValue } from "../../../components/wms/role-scope-fields"
import { WmsGrid } from "../../../components/wms/wms-grid"
import { usePermissions } from "../../../hooks/use-permissions"
import {
  api,
  type ScopeNodeView,
  type TeamMember,
  type TenantContextResponse,
  type TenantOption,
} from "../../../lib/wms"

/**
 * Access Scope — who has which role, where, in the Project.
 *
 * - A Project Admin (or Super Admin) sees everyone in the Project and gives
 *   any role at the levels it allows (SRS §4), several ULBs included.
 * - A ULB Admin sees their ULB's people and gives Control Room operators,
 *   Field Engineers and Viewers DMAs / Sub-DMAs of their ULB (BR-P-07).
 * - The platform administrator without a membership gives people a
 *   Project-level role in any Project (e.g. its first Project Admin) — and
 *   sees no Project data (DL-19).
 *
 * Changes apply on the person's next request. The server enforces every rule
 * shown here; a refused change shows the SRS message.
 */

interface Row {
  user_id: string
  email: string
  name: string | null
  role: string | null
  role_name: string | null
  scope: ScopeNodeView[]
  member: boolean
  /** Platform view: the person's Projects, as "UMPESL · PA". */
  projects?: string
}

const rowColumn = createDataTableColumnHelper<Row>()

/** A platform user, as `/admin/users` lists them. */
interface UserRow {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
}

const fullName = (u: UserRow) => [u.first_name, u.last_name].filter(Boolean).join(" ") || null

const AccessScopePage = () => {
  const { can, isLoading } = usePermissions()
  const [context, setContext] = useState<TenantContextResponse | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [tenants, setTenants] = useState<TenantOption[]>([])
  const [editing, setEditing] = useState<Row | null>(null)
  const [version, setVersion] = useState(0)

  const platformOnly = context?.kind === "none" && context.platform_admin
  const wholeProject = context?.kind === "tenant" && context.scope.length === 0
  const ulbAdmin = context?.kind === "tenant" && context.role?.code === "UA"
  const mayAssign = platformOnly || (context?.kind === "tenant" && can("wms_team", "update"))

  useEffect(() => {
    api<TenantContextResponse>("/admin/me/tenant")
      .then(setContext)
      .catch((error: Error) => toast.error(error.message))
  }, [])

  const load = useCallback(async (ctx: TenantContextResponse) => {
    if (ctx.kind === "none" && ctx.platform_admin) {
      const [users, tenantsBody] = await Promise.all([
        api<{ users: UserRow[] }>("/admin/users?limit=200&fields=id,email,first_name,last_name"),
        api<{ tenants: TenantOption[] }>("/admin/tenancy/tenants"),
      ])
      setTenants(tenantsBody.tenants)
      const ids = users.users.map((u) => u.id).join(",")
      const { memberships } = await api<{
        memberships: Record<string, Array<{ code: string; role: string | null }>>
      }>(`/admin/tenancy/memberships?user_id=${encodeURIComponent(ids)}`)
      setRows(
        users.users.map((u) => ({
          user_id: u.id,
          email: u.email,
          name: fullName(u),
          role: null,
          role_name: null,
          scope: [],
          member: (memberships[u.id] ?? []).length > 0,
          projects: (memberships[u.id] ?? []).map((m) => `${m.code} · ${m.role ?? "—"}`).join(", "),
        }))
      )
      return
    }
    if (ctx.kind !== "tenant") return
    // Whole-Project viewers list everyone; a ULB Admin their own ULB.
    const node = ctx.scope.length === 0 ? null : ctx.scope[0]?.id
    const body = await api<{ members: TeamMember[] }>(
      `/admin/wms/team${node ? `?node_id=${node}` : ""}`
    )
    setRows(
      body.members.map((m) => ({
        user_id: m.user_id,
        email: m.email,
        name: m.name,
        role: m.role,
        role_name: m.role_name,
        scope: m.scope,
        member: true,
      }))
    )
  }, [])

  useEffect(() => {
    if (context) load(context).catch((error: Error) => toast.error(error.message))
  }, [context, load, version])

  const remove = async (row: Row) => {
    try {
      await api(`/admin/wms/team/${row.user_id}`, { method: "DELETE" })
      toast.success(`${row.name ?? row.email} removed from the Project`)
      setVersion((v) => v + 1)
    } catch (error) {
      toast.error((error as Error).message)
    }
  }

  // Rebuilt each render: the buttons read `mayAssign`.
  const columns = [
    rowColumn.accessor("email", {
      header: "Person",
      enableSorting: true,
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col">
          <span className="truncate">{row.original.name ?? "—"}</span>
          <span className="text-ui-fg-subtle truncate text-xs">{row.original.email}</span>
        </div>
      ),
    }),
    ...(platformOnly
      ? [
          rowColumn.accessor("projects", {
            header: "Projects · role",
            cell: ({ getValue }) => (
              <span className="truncate">{getValue() || <span className="text-ui-fg-muted">None</span>}</span>
            ),
          }),
        ]
      : [
          rowColumn.accessor("role_name", {
            header: "Role",
            enableSorting: true,
            cell: ({ getValue }) =>
              getValue() ? <Badge size="small">{getValue()}</Badge> : <span className="text-ui-fg-muted">—</span>,
          }),
          rowColumn.accessor("scope", {
            header: "Areas",
            cell: ({ row }) => <AreasSummary scope={row.original.scope} member={row.original.member} />,
          }),
        ]),
    rowColumn.display({
      id: "edit",
      header: "",
      cell: ({ row }) =>
        mayAssign ? (
          <div className="flex gap-1">
            <Button size="small" variant="secondary" onClick={() => setEditing(row.original)}>
              {platformOnly ? "Give Project access" : "Change access"}
            </Button>
            {!platformOnly && (
              <Button size="small" variant="transparent" onClick={() => void remove(row.original)}>
                Remove
              </Button>
            )}
          </div>
        ) : null,
    }),
  ]

  if (isLoading || !context) return null
  if (context.kind === "none" && !platformOnly) {
    return (
      <Container className="p-6">
        <Text>You do not have access to a project. Contact your administrator.</Text>
      </Container>
    )
  }
  if (context.kind === "tenant" && !wholeProject && !ulbAdmin) {
    return (
      <Container className="flex flex-col gap-3 p-6">
        <ProjectSwitcher context={context} />
        <Text>Only Project Admins and ULB Admins manage access scope.</Text>
      </Container>
    )
  }

  return (
    <Container className="flex flex-col gap-y-4 p-6">
      <div className="flex flex-col gap-2">
        <Heading level="h1">Access Scope</Heading>
        <ProjectSwitcher context={context} />
        <Text size="small" className="text-ui-fg-subtle">
          {platformOnly
            ? "Give people a Project-level role in a Project — for example its first Project Admin. Platform administrators see no Project data without a membership of their own."
            : ulbAdmin
              ? "People in your ULB. You can give Field Engineers and Viewers DMAs and Sub-DMAs of your ULB."
              : "Everyone in the Project: each person's role, and where it applies. A Circle covers its ULBs; a ULB its DMAs."}
        </Text>
      </div>
      <WmsGrid
        rows={rows ?? []}
        loading={rows === null}
        columns={columns}
        getRowId={(r) => r.user_id}
        searchText={(r) =>
          `${r.name ?? ""} ${r.email} ${r.role_name ?? ""} ${r.projects ?? ""} ${r.scope.map((a) => a.label).join(" ")}`
        }
        searchPlaceholder="Search people…"
      />
      {editing && (
        <AccessDrawer
          row={editing}
          tenants={platformOnly ? tenants : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            setVersion((v) => v + 1)
          }}
        />
      )}
    </Container>
  )
}

/** Drawer: a person's role and areas in the Project (or, for the platform admin, in a chosen Project). */
const AccessDrawer = ({
  row,
  tenants,
  onClose,
  onSaved,
}: {
  row: Row
  /** Platform administrator: the Projects to choose from. */
  tenants: TenantOption[] | null
  onClose: () => void
  onSaved: () => void
}) => {
  const [tenantId, setTenantId] = useState<string>(tenants?.[0]?.id ?? "")
  const [value, setValue] = useState<RoleScopeValue>({
    role: row.role ?? undefined,
    node_ids: row.scope.map((s) => s.id),
  })
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      if (tenants) {
        await api(`/admin/tenancy/users/${row.user_id}/memberships`, {
          method: "POST",
          body: JSON.stringify({ tenant_id: tenantId, role: value.role, node_ids: [] }),
        })
      } else {
        await api(`/admin/wms/team/${row.user_id}`, {
          method: "POST",
          body: JSON.stringify({ role: value.role, node_ids: value.node_ids }),
        })
      }
      toast.success("Access updated — applies on their next click")
      onSaved()
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Access — {row.name ?? row.email}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
          {tenants && (
            <Select value={tenantId} onValueChange={setTenantId}>
              <Select.Trigger>
                <Select.Value placeholder="Choose a Project" />
              </Select.Trigger>
              <Select.Content>
                {tenants.map((t) => (
                  <Select.Item key={t.id} value={t.id}>
                    {t.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          )}
          <RoleScopeFields value={value} onChange={setValue} projectOnly={!!tenants} />
        </Drawer.Body>
        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} isLoading={saving} disabled={!value.role || (!!tenants && !tenantId)}>
            Save
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

export const config = defineRouteConfig({
  label: "Access Scope",
})

export default AccessScopePage
