import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  Input,
  Label,
  Select,
  Tabs,
  Text,
  Textarea,
  clx,
  createDataTableColumnHelper,
  toast,
} from "@medusajs/ui"
import { BuildingStorefront, ChevronDownMini, ChevronRightMini, PlusMini } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"

import { ModuleGate } from "../../components/permission-gate"
import { AreasSummary } from "../../components/wms/areas-summary"
import { ProjectSwitcher } from "../../components/wms/project-switcher"
import { WmsGrid } from "../../components/wms/wms-grid"
import { usePermissions } from "../../hooks/use-permissions"
import {
  api,
  KIND_LABEL,
  loadNetwork,
  nodesUnder,
  RELATION_LABEL,
  statusBadge,
  type Network,
  type NetworkNode,
  type NodeKind,
  type TeamMember,
  type TenantContextResponse,
} from "../../lib/wms"

/**
 * Water Network (UMPESL WMS) — the viewer's part of their Project.
 *
 * Left: the tree (Project → Circle → ULB → DMA → Sub-DMA). It holds ONLY
 * what the viewer may see: a Project Admin sees everything, a ULB Admin
 * their ULB (with its Circle above, for orientation and approval), a Field
 * Engineer their Sub-DMAs (with the DMA above greyed, by name only). Right:
 * the selected node's figures, consumers, meters and team, and the Circle
 * set-up actions (submit, approve, send back) where the viewer may take them.
 *
 * Above: hierarchy changes waiting for a checker. The server decides all of
 * it (tenant context, Cerbos Project + scope rules, the WMS service); this
 * page only mirrors the rules to avoid offering what would be refused.
 */

/** What is selected in the tree: the whole visible area, or one node. */
type Selection = { kind: "root" } | { kind: NodeKind; node: NetworkNode }

interface Row {
  id: string
  [key: string]: unknown
}

/** An item waiting for a checker (`GET /admin/wms/approvals`). */
type Pending = NetworkNode & { mine: boolean }

/** Columns for record rows (consumers, meters). */
const rowColumn = createDataTableColumnHelper<Row>()
/** Columns for team members. */
const teamColumn = createDataTableColumnHelper<TeamMember>()
/** Columns for the approvals table. */
const pendingColumn = createDataTableColumnHelper<Pending>()

const WaterNetworkPage = () => {
  const { can } = usePermissions()
  const [context, setContext] = useState<TenantContextResponse | null>(null)
  const [network, setNetwork] = useState<Network | null>(null)
  const [pending, setPending] = useState<Pending[]>([])
  const [selection, setSelection] = useState<Selection>({ kind: "root" })
  const [version, setVersion] = useState(0)

  const wholeProject = context?.kind === "tenant" && context.scope.length === 0
  // No super-admin shortcut: WMS rights are the viewer's Project role (DL-19).
  const allowed = useCallback((resource: string, action: string) => can(resource, action), [can])

  useEffect(() => {
    api<TenantContextResponse>("/admin/me/tenant")
      .then(setContext)
      .catch((error: Error) => toast.error(error.message))
  }, [])

  const ready = context?.kind === "tenant"
  useEffect(() => {
    if (!ready) return
    let cancelled = false
    Promise.all([
      loadNetwork(),
      api<{ circles: Pending[]; ulbs: Pending[] }>("/admin/wms/approvals").catch(() => ({
        circles: [],
        ulbs: [],
      })),
    ])
      .then(([n, p]) => {
        if (cancelled) return
        setNetwork(n)
        setPending([
          ...p.circles.map((c) => ({ ...c, kind: "circle" as const })),
          ...p.ulbs.map((u) => ({ ...u, kind: "ulb" as const })),
        ])
        // Keep the selection on the refreshed copy of the node.
        setSelection((s) => {
          if (s.kind === "root") return s
          const fresh = n.nodes.find((x) => x.id === s.node.id)
          return fresh ? { kind: fresh.kind, node: fresh } : { kind: "root" }
        })
      })
      .catch((error: Error) => toast.error(error.message))
    return () => {
      cancelled = true
    }
  }, [ready, version])

  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  const mine = useMemo(() => new Set(pending.filter((p) => p.mine).map((p) => p.id)), [pending])

  return (
    <Container className="flex flex-col gap-y-4 p-6">
      <div className="flex flex-col gap-y-2">
        <Heading level="h1">Water Network</Heading>
        <ProjectSwitcher context={context} />
      </div>
      {ready && pending.length > 0 && (
        <ApprovalsPanel rows={pending} allowed={allowed} onChanged={refresh} />
      )}
      {ready && network && context && (
        <div className="flex flex-col gap-4 md:flex-row">
          <NetworkTree
            network={network}
            projectName={context.tenant?.name ?? "Project"}
            wholeProject={wholeProject}
            selection={selection}
            onSelect={setSelection}
            canCreateCircle={wholeProject && allowed("wms_circle", "create")}
            onCreated={refresh}
          />
          <div className="min-w-0 flex-1">
            <NodeDetail
              key={`${selection.kind === "root" ? "root" : selection.node.id}:${version}`}
              selection={selection}
              network={network}
              context={context}
              wholeProject={wholeProject}
              mine={mine}
              allowed={allowed}
              onChanged={refresh}
            />
          </div>
        </div>
      )}
    </Container>
  )
}

// ── Approvals ──────────────────────────────────────────────────────────────

/**
 * Circle set-up waiting for a checker (SRS BR-H-08 / BR-H-09): submitted
 * Circles, and ULBs added to approved Circles. The maker sees their own
 * submissions but cannot decide them (E-RA-08).
 */
const ApprovalsPanel = ({
  rows,
  allowed,
  onChanged,
}: {
  rows: Pending[]
  allowed: (resource: string, action: string) => boolean
  onChanged: () => void
}) => {
  const [busy, setBusy] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<Pending | null>(null)

  const approve = async (row: Pending) => {
    setBusy(row.id)
    try {
      await api(`/admin/wms/${row.kind === "circle" ? "circles" : "ulbs"}/${row.id}/approve`, { method: "POST" })
      toast.success(`${KIND_LABEL[row.kind]} ${row.code} approved`)
      onChanged()
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const columns = [
    pendingColumn.accessor("kind", {
      header: "What",
      cell: ({ getValue }) => (getValue() === "circle" ? "Circle set-up" : "ULB added"),
    }),
    pendingColumn.accessor("code", {
      header: "Code",
      enableSorting: true,
      cell: ({ row }) => `${row.original.code} — ${row.original.name}`,
    }),
    pendingColumn.accessor("mine", {
      header: "Submitted by",
      cell: ({ getValue }) => (getValue() ? <Badge size="2xsmall">You</Badge> : "Someone else"),
    }),
    pendingColumn.display({
      id: "actions",
      header: "",
      cell: ({ row }) => {
        const r = row.original
        const resource = r.kind === "circle" ? "wms_circle" : "wms_ulb"
        if (r.mine || !allowed(resource, "approve")) {
          return (
            <Text size="small" className="text-ui-fg-subtle">
              {r.mine ? "Waiting for another checker" : "—"}
            </Text>
          )
        }
        return (
          <div className="flex gap-2">
            <Button size="small" disabled={busy === r.id} onClick={() => void approve(r)}>
              Approve
            </Button>
            <Button size="small" variant="secondary" disabled={busy === r.id} onClick={() => setRejecting(r)}>
              {r.kind === "circle" ? "Send back" : "Reject"}
            </Button>
          </div>
        )
      },
    }),
  ]

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <div>
        <Heading level="h3">Awaiting approval</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Once approved, a Circle's code, its ULB list and each ULB's Circle are locked for good.
        </Text>
      </div>
      <WmsGrid rows={rows} columns={columns} getRowId={(r) => r.id} pageSize={5} />
      {rejecting && (
        <RejectDrawer
          item={rejecting}
          onClose={() => setRejecting(null)}
          onDone={() => {
            setRejecting(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

// ── Tree ───────────────────────────────────────────────────────────────────

const LEVEL_TAG: Record<NodeKind, string> = { circle: "Circle", ulb: "ULB", dma: "DMA", sub_dma: "Sub" }

const NetworkTree = ({
  network,
  projectName,
  wholeProject,
  selection,
  onSelect,
  canCreateCircle,
  onCreated,
}: {
  network: Network
  projectName: string
  wholeProject: boolean
  selection: Selection
  onSelect: (s: Selection) => void
  canCreateCircle: boolean
  onCreated: () => void
}) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [creating, setCreating] = useState(false)
  const selectedId = selection.kind === "root" ? null : selection.node.id

  const toggle = (id: string, open: boolean) =>
    setCollapsed((c) => {
      const next = new Set(c)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })

  const renderChildren = (path: string, depth: number) => {
    const nodes = network.children.get(path) ?? []
    if (nodes.length === 0) return null
    return (
      <div
        className={clx(
          "flex flex-col gap-0.5 border-l pl-2",
          depth === 0 ? "border-ui-border-strong ml-3" : "border-ui-border-base ml-5"
        )}
      >
        {nodes.map((node) => {
          const hasChildren = (network.children.get(node.scope_path) ?? []).length > 0
          const open = !collapsed.has(node.id)
          // Circles and ULBs shown as context are still whole rows (the
          // hierarchy is not business data); context DMAs are names only.
          const selectable = node.in_scope || node.kind === "circle" || node.kind === "ulb"
          const badge = statusBadge(node)
          return (
            <div key={node.id} className="flex flex-col gap-0.5">
              <div className="flex items-center">
                {hasChildren ? (
                  <button
                    type="button"
                    className="text-ui-fg-muted p-0.5"
                    aria-label={open ? "Collapse" : "Expand"}
                    onClick={() => toggle(node.id, open)}
                  >
                    {open ? <ChevronDownMini /> : <ChevronRightMini />}
                  </button>
                ) : (
                  <span className="w-5 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <TreeItem
                    level={LEVEL_TAG[node.kind]}
                    label={`${node.code} — ${node.name}`}
                    badge={badge ?? undefined}
                    context={!node.in_scope}
                    selectable={selectable}
                    selected={selectedId === node.id}
                    onClick={() => selectable && onSelect({ kind: node.kind, node })}
                  />
                </div>
              </div>
              {open && renderChildren(node.scope_path, depth + 1)}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-1 rounded-lg border p-3 md:w-80 md:shrink-0 md:self-start">
      <TreeItem
        label={wholeProject ? projectName : "My areas"}
        hint={wholeProject ? "Whole Project" : undefined}
        selectable
        selected={selection.kind === "root"}
        onClick={() => onSelect({ kind: "root" })}
        bold
      />
      {renderChildren("", 0)}
      {network.nodes.length === 0 && (
        <Text size="small" className="text-ui-fg-subtle">No Circles set up yet.</Text>
      )}
      {canCreateCircle && (
        <Button size="small" variant="secondary" onClick={() => setCreating(true)}>
          <PlusMini /> New Circle
        </Button>
      )}
      {creating && (
        <CreateDrawer
          title="New Circle"
          note="A Circle starts as a draft. Add its ULBs, then submit it: a second person approves it, and it is locked."
          path="/admin/wms/circles"
          fields={[
            { field: "code", label: "Code", required: true },
            { field: "name", label: "Name (English)", required: true },
            { field: "name_hi", label: "Name (Hindi)" },
          ]}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false)
            onCreated()
          }}
        />
      )}
    </div>
  )
}

/**
 * One row of the tree: a full-width, single-line button (long names are cut
 * with an ellipsis; the full text is in the tooltip). It never grows in
 * height — rows sit in a vertical list, so width is the only thing to fill.
 */
const TreeItem = ({
  label,
  hint,
  level,
  badge,
  selected,
  selectable,
  context = false,
  bold = false,
  onClick,
}: {
  label: string
  /** Small secondary text after the label, e.g. "Whole Project". */
  hint?: string
  /** Small tag naming the node's level ("Circle", "ULB", "DMA", "Sub"). */
  level?: string
  badge?: { color: "grey" | "orange" | "green"; label: string }
  selected: boolean
  selectable: boolean
  context?: boolean
  bold?: boolean
  onClick: () => void
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!selectable}
    title={context ? `${label} — shown for orientation, above your areas` : label}
    className={clx(
      "flex w-full min-w-0 items-center gap-1.5 rounded px-2 py-1 text-left text-sm",
      selected && "bg-ui-bg-base-pressed font-medium",
      !selected && selectable && "hover:bg-ui-bg-base-hover",
      context && "text-ui-fg-disabled italic",
      !selectable && "cursor-default",
      bold && "font-medium"
    )}
  >
    {level && (
      <span className="text-ui-fg-muted shrink-0 rounded border px-1 text-[10px] font-normal uppercase leading-4 not-italic">
        {level}
      </span>
    )}
    <span className="min-w-0 truncate">{label}</span>
    {hint && <span className="text-ui-fg-subtle shrink-0 text-xs font-normal">· {hint}</span>}
    {badge && (
      <Badge size="2xsmall" color={badge.color} className="shrink-0 not-italic">
        {badge.label}
      </Badge>
    )}
  </button>
)

// ── Node detail ────────────────────────────────────────────────────────────

/** Which levels each selection counts below it, for the first cards. */
const CHILD_KINDS: Record<Selection["kind"], NodeKind[]> = {
  root: ["circle", "ulb", "dma"],
  circle: ["ulb", "dma"],
  ulb: ["dma", "sub_dma"],
  dma: ["sub_dma"],
  sub_dma: [],
}

const PLURAL: Record<NodeKind, string> = { circle: "Circles", ulb: "ULBs", dma: "DMAs", sub_dma: "Sub-DMAs" }

const NodeDetail = ({
  selection,
  network,
  context,
  wholeProject,
  mine,
  allowed,
  onChanged,
}: {
  selection: Selection
  network: Network
  context: TenantContextResponse
  wholeProject: boolean
  /** Ids of hierarchy items the viewer submitted (they cannot approve them). */
  mine: Set<string>
  allowed: (resource: string, action: string) => boolean
  onChanged: () => void
}) => {
  const node = selection.kind === "root" ? null : selection.node
  const query = node ? `node_id=${encodeURIComponent(node.id)}` : ""
  const byId = useMemo(() => new Map(network.nodes.map((n) => [n.id, n])), [network])
  const under = useMemo(
    () => nodesUnder(network, node?.scope_path ?? "").filter((n) => n.id !== node?.id),
    [network, node]
  )

  const childCards = CHILD_KINDS[selection.kind].map((kind) => ({
    label: PLURAL[kind],
    value: under.filter((n) => n.kind === kind && n.in_scope).length,
  }))
  const subDmas = under.filter((n) => n.kind === "sub_dma" && n.in_scope)
  if (node?.kind === "sub_dma") subDmas.push(node)

  const [stats, setStats] = useState<{ consumers: number; meters: number; faulty: number } | null>(null)
  useEffect(() => {
    const count = (path: string, extra = "") =>
      api<{ count: number }>(`${path}?limit=1${extra}${query ? `&${query}` : ""}`).then((b) => b.count)
    Promise.all([
      count("/admin/wms/consumers"),
      count("/admin/wms/meters"),
      count("/admin/wms/meters", "&status=faulty"),
    ])
      .then(([consumers, meters, faulty]) => setStats({ consumers, meters, faulty }))
      .catch((error: Error) => toast.error(error.message))
  }, [query])

  const [drawer, setDrawer] = useState<"rename" | "child" | "reject" | null>(null)
  const [busy, setBusy] = useState(false)
  const breadcrumb = node
    ? node.scope_path
        .split("/")
        .map((id) => byId.get(id)?.code ?? "…")
        .join(" › ")
    : context.tenant?.name

  const act = async (path: string, method: "POST" | "DELETE", done: string) => {
    setBusy(true)
    try {
      await api(path, { method })
      toast.success(done)
      onChanged()
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const ownCircle = node?.kind === "ulb" ? byId.get(node.scope_path.split("/")[0]) : undefined
  const actions = node ? nodeActions(node, { wholeProject, allowed, mine, ownCircle }) : null
  const resourcePath = node ? `/admin/wms/${node.kind === "circle" ? "circles" : node.kind === "ulb" ? "ulbs" : node.kind === "dma" ? "dmas" : "sub-dmas"}/${node.id}` : ""

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Text size="small" className="text-ui-fg-subtle">{breadcrumb}</Text>
          <div className="flex items-center gap-2">
            <Heading level="h2">{node ? `${node.code} — ${node.name}` : "Overview"}</Heading>
            {node && statusBadge(node) && (
              <Badge color={statusBadge(node)!.color}>{statusBadge(node)!.label}</Badge>
            )}
          </div>
          {node?.name_hi && <Text size="small" className="text-ui-fg-subtle">{node.name_hi}</Text>}
          {node?.original_code && (
            <Text size="xsmall" className="text-ui-fg-muted">Imported as {node.original_code}</Text>
          )}
        </div>
        {node && actions && (
          <div className="flex flex-wrap gap-2">
            {actions.child && (
              <Button size="small" variant="secondary" onClick={() => setDrawer("child")}>
                <PlusMini /> New {KIND_LABEL[actions.child]}
              </Button>
            )}
            {actions.submit && (
              <Button size="small" disabled={busy} onClick={() => void act(`${resourcePath}/submit`, "POST", "Sent for approval")}>
                Submit for approval
              </Button>
            )}
            {actions.approve && (
              <Button size="small" disabled={busy} onClick={() => void act(`${resourcePath}/approve`, "POST", "Approved and locked")}>
                Approve
              </Button>
            )}
            {actions.approve && (
              <Button size="small" variant="secondary" disabled={busy} onClick={() => setDrawer("reject")}>
                {node.kind === "circle" ? "Send back" : "Reject"}
              </Button>
            )}
            {actions.edit && (
              <Button size="small" variant="secondary" onClick={() => setDrawer("rename")}>
                Edit
              </Button>
            )}
            {actions.discard && (
              <Button
                size="small"
                variant="danger"
                disabled={busy}
                onClick={() => void act(resourcePath, "DELETE", node.kind === "circle" ? "Draft Circle discarded" : "ULB removed")}
              >
                {node.kind === "circle" ? "Discard draft" : "Remove"}
              </Button>
            )}
          </div>
        )}
      </div>

      {node?.kind === "circle" && node.status === "draft" && node.rejection_reason && (
        <Text size="small" className="text-ui-fg-error">Sent back: {node.rejection_reason}</Text>
      )}
      {node?.kind === "ulb" && node.status === "pending" && (
        <Text size="small" className="text-ui-fg-subtle">
          Pending approval — this ULB takes no users, DMAs or data until it is approved.
        </Text>
      )}

      <div
        className={clx(
          "grid grid-cols-2 gap-3",
          childCards.length === 3 && "md:grid-cols-6",
          childCards.length === 2 && "md:grid-cols-5",
          childCards.length === 1 && "md:grid-cols-4",
          childCards.length === 0 && "md:grid-cols-3"
        )}
      >
        {childCards.map((c) => (
          <StatCard key={c.label} label={c.label} value={c.value} />
        ))}
        <StatCard label="Consumers" value={stats?.consumers} />
        <StatCard label="Meters" value={stats?.meters} />
        <StatCard label="Faulty meters" value={stats?.faulty} warn />
      </div>

      <Tabs defaultValue="consumers">
        <Tabs.List>
          <Tabs.Trigger value="consumers">Consumers</Tabs.Trigger>
          <Tabs.Trigger value="meters">Meters</Tabs.Trigger>
          {node && allowed("wms_team", "read") && <Tabs.Trigger value="team">Team</Tabs.Trigger>}
        </Tabs.List>
        <Tabs.Content value="consumers" className="pt-4">
          <RecordTab
            kind="consumers"
            query={query}
            subDmas={subDmas}
            canCreate={allowed("wms_consumer", "create")}
            onChanged={onChanged}
          />
        </Tabs.Content>
        <Tabs.Content value="meters" className="pt-4">
          <RecordTab
            kind="meters"
            query={query}
            subDmas={subDmas}
            canCreate={allowed("wms_meter", "create")}
            onChanged={onChanged}
          />
        </Tabs.Content>
        {node && (
          <Tabs.Content value="team" className="pt-4">
            <TeamTab node={node} context={context} wholeProject={wholeProject} mayAssign={allowed("wms_team", "update")} />
          </Tabs.Content>
        )}
      </Tabs>

      {drawer === "rename" && node && (
        <RenameDrawer
          node={node}
          path={resourcePath}
          onClose={() => setDrawer(null)}
          onSaved={() => {
            setDrawer(null)
            onChanged()
          }}
        />
      )}
      {drawer === "reject" && node && (
        <RejectDrawer
          item={node}
          onClose={() => setDrawer(null)}
          onDone={() => {
            setDrawer(null)
            onChanged()
          }}
        />
      )}
      {drawer === "child" && node && actions?.child && (
        <CreateDrawer
          title={`New ${KIND_LABEL[actions.child]} in ${node.code}`}
          note={
            actions.child === "ulb"
              ? node.status === "approved"
                ? "This Circle is approved: the new ULB stays pending until a second person approves it."
                : "The ULB goes live when its Circle is approved."
              : undefined
          }
          path={`/admin/wms/${actions.child === "ulb" ? "ulbs" : actions.child === "dma" ? "dmas" : "sub-dmas"}`}
          fixed={
            actions.child === "ulb"
              ? { circle_id: node.id }
              : actions.child === "dma"
                ? { ulb_id: node.id }
                : { dma_id: node.id }
          }
          fields={[
            { field: "code", label: "Code", required: true },
            { field: "name", label: "Name (English)", required: true },
            { field: "name_hi", label: "Name (Hindi)" },
          ]}
          onClose={() => setDrawer(null)}
          onCreated={() => {
            setDrawer(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

/** What the viewer may do to a node, mirroring the server's rules. */
function nodeActions(
  node: NetworkNode,
  {
    wholeProject,
    allowed,
    mine,
    ownCircle,
  }: {
    wholeProject: boolean
    allowed: (resource: string, action: string) => boolean
    mine: Set<string>
    ownCircle?: NetworkNode
  }
): { child?: NodeKind; submit?: boolean; approve?: boolean; edit?: boolean; discard?: boolean } {
  switch (node.kind) {
    case "circle":
      return {
        child: wholeProject && node.status !== "submitted" && allowed("wms_ulb", "create") ? "ulb" : undefined,
        submit: wholeProject && node.status === "draft" && allowed("wms_circle", "update"),
        approve: node.status === "submitted" && !mine.has(node.id) && allowed("wms_circle", "approve"),
        edit: node.in_scope && allowed("wms_circle", "update"),
        discard: wholeProject && node.status === "draft" && allowed("wms_circle", "delete"),
      }
    case "ulb": {
      const pending = node.status === "pending"
      return {
        child: !pending && node.in_scope && allowed("wms_dma", "create") ? "dma" : undefined,
        approve: pending && !!node.submitted_by && !mine.has(node.id) && allowed("wms_ulb", "approve"),
        edit: node.in_scope && allowed("wms_ulb", "update"),
        discard: wholeProject && pending && ownCircle?.status === "draft" && allowed("wms_ulb", "delete"),
      }
    }
    case "dma":
      return {
        child: allowed("wms_sub_dma", "create") ? "sub_dma" : undefined,
        edit: node.in_scope && allowed("wms_dma", "update"),
      }
    case "sub_dma":
      return { edit: allowed("wms_sub_dma", "update") }
  }
}

const StatCard = ({ label, value, warn = false }: { label: string; value?: number; warn?: boolean }) => (
  <div className="rounded-lg border p-3">
    <Text
      size="xlarge"
      weight="plus"
      className={clx(warn && (value ?? 0) > 0 && "text-ui-fg-error")}
    >
      {value ?? "…"}
    </Text>
    <Text size="small" className="text-ui-fg-subtle">{label}</Text>
  </div>
)

// ── Consumers / meters ─────────────────────────────────────────────────────

const RecordTab = ({
  kind,
  query,
  subDmas,
  canCreate,
  onChanged,
}: {
  kind: "consumers" | "meters"
  query: string
  subDmas: NetworkNode[]
  canCreate: boolean
  onChanged: () => void
}) => {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [consumers, setConsumers] = useState<Row[]>([])
  const [creating, setCreating] = useState(false)
  const [version, setVersion] = useState(0)
  const q = query ? `&${query}` : ""

  useEffect(() => {
    let cancelled = false
    api<Record<string, unknown>>(`/admin/wms/${kind}?limit=100${q}`)
      .then((body) => !cancelled && setRows((body[kind] as Row[]) ?? []))
      .catch((error: Error) => toast.error(error.message))
    if (kind === "meters") {
      api<{ consumers: Row[] }>(`/admin/wms/consumers?limit=200${q}`)
        .then((body) => !cancelled && setConsumers(body.consumers))
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [kind, q, version])

  const subName = (id: unknown) => subDmas.find((s) => s.id === id)?.code ?? "—"
  const consumerName = (id: unknown) =>
    (consumers.find((c) => c.id === id)?.consumer_number as string | undefined) ?? "—"

  // Rebuilt each render: the link columns read the loaded Sub-DMAs / consumers.
  const text = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v))
  const columns =
    kind === "consumers"
      ? [
          rowColumn.accessor("consumer_number", { header: "Consumer No.", cell: (c) => text(c.getValue()) }),
          rowColumn.accessor("name", { header: "Name", cell: (c) => text(c.getValue()) }),
          rowColumn.accessor("category", { header: "Category", cell: (c) => text(c.getValue()) }),
          rowColumn.accessor("sub_dma_id", { header: "Sub-DMA", cell: (c) => subName(c.getValue()) }),
          rowColumn.accessor("status", { header: "Status", cell: (c) => text(c.getValue()) }),
        ]
      : [
          rowColumn.accessor("serial", { header: "Serial", cell: (c) => text(c.getValue()) }),
          rowColumn.accessor("vendor", { header: "Vendor", cell: (c) => text(c.getValue()) }),
          rowColumn.accessor("consumer_id", { header: "Consumer", cell: (c) => consumerName(c.getValue()) }),
          rowColumn.accessor("status", {
            header: "Status",
            cell: (c) => <MeterStatus status={String(c.getValue())} />,
          }),
        ]

  return (
    <div className="flex flex-col gap-3">
      <WmsGrid
        rows={rows ?? []}
        loading={rows === null}
        columns={columns}
        getRowId={(r) => r.id}
        searchText={(r) =>
          kind === "consumers"
            ? `${String(r.consumer_number)} ${String(r.name)} ${String(r.category)}`
            : `${String(r.serial)} ${String(r.vendor ?? "")} ${String(r.status)}`
        }
        searchPlaceholder={kind === "consumers" ? "Search consumers…" : "Search meters…"}
        toolbarActions={
          canCreate ? (
            <Button size="small" variant="secondary" onClick={() => setCreating(true)}>
              <PlusMini /> New {kind === "consumers" ? "consumer" : "meter"}
            </Button>
          ) : undefined
        }
      />
      {creating && (
        <CreateDrawer
          title={kind === "consumers" ? "New consumer" : "New meter"}
          path={`/admin/wms/${kind}`}
          fields={
            kind === "consumers"
              ? [
                  { field: "consumer_number", label: "Consumer number", required: true },
                  { field: "name", label: "Name", required: true },
                  {
                    field: "sub_dma_id",
                    label: "Sub-DMA",
                    required: true,
                    options: subDmas.map((s) => ({ id: s.id, label: `${s.code} — ${s.name}` })),
                  },
                  { field: "address", label: "Address" },
                ]
              : [
                  { field: "serial", label: "Serial", required: true },
                  { field: "vendor", label: "Vendor" },
                  {
                    field: "consumer_id",
                    label: "Consumer",
                    required: true,
                    options: consumers.map((c) => ({
                      id: c.id,
                      label: `${String(c.consumer_number)} — ${String(c.name)}`,
                    })),
                  },
                ]
          }
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false)
            setVersion((v) => v + 1)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

const MeterStatus = ({ status }: { status: string }) => (
  <Badge color={status === "faulty" ? "red" : status === "active" ? "green" : "grey"}>{status}</Badge>
)

// ── Team ───────────────────────────────────────────────────────────────────

const TeamTab = ({
  node,
  context,
  wholeProject,
  mayAssign,
}: {
  node: NetworkNode
  context: TenantContextResponse
  wholeProject: boolean
  mayAssign: boolean
}) => {
  const [members, setMembers] = useState<TeamMember[] | null>(null)
  const [everyone, setEveryone] = useState<TeamMember[]>([])
  const [pick, setPick] = useState("")
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  // A whole-Project admin picks from everyone; a ULB Admin from their ULB.
  const poolNode = wholeProject ? null : context.scope[0]?.id ?? null

  useEffect(() => {
    api<{ members: TeamMember[] }>(`/admin/wms/team?node_id=${node.id}`)
      .then((b) => setMembers(b.members))
      .catch((error: Error) => toast.error(error.message))
    if (mayAssign && (wholeProject || poolNode)) {
      api<{ members: TeamMember[] }>(`/admin/wms/team${poolNode ? `?node_id=${poolNode}` : ""}`)
        .then((b) => setEveryone(b.members))
        .catch(() => undefined)
    }
  }, [node.id, mayAssign, wholeProject, poolNode, version])

  const setAreas = async (member: TeamMember, nodeIds: string[]) => {
    setBusy(true)
    try {
      await api(`/admin/wms/team/${member.user_id}`, {
        method: "POST",
        body: JSON.stringify({ role: member.role, node_ids: nodeIds }),
      })
      toast.success("Team updated — applies on their next click")
      setPick("")
      setVersion((v) => v + 1)
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // Rebuilt each render: the Remove button reads `busy` and this node.
  const teamColumns = [
    teamColumn.accessor("email", {
      header: "Person",
      enableSorting: true,
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col">
          <span className="truncate">{row.original.name ?? "—"}</span>
          <span className="text-ui-fg-subtle truncate text-xs">{row.original.email}</span>
        </div>
      ),
    }),
    teamColumn.accessor("role_name", {
      header: "Role",
      enableSorting: true,
      cell: ({ getValue }) => <span className="truncate">{getValue() ?? "—"}</span>,
    }),
    teamColumn.accessor("relation", {
      header: "Works here",
      enableSorting: true,
      cell: ({ getValue }) => (
        <Badge size="small" color={getValue() === "assigned" ? "blue" : "grey"}>
          {RELATION_LABEL[getValue()]}
        </Badge>
      ),
    }),
    teamColumn.accessor("scope", {
      header: "Areas",
      cell: ({ getValue }) => <AreasSummary scope={getValue()} />,
    }),
    ...(mayAssign
      ? [
          teamColumn.display({
            id: "remove",
            header: "",
            cell: ({ row }) => {
              const m = row.original
              if (m.relation !== "assigned") return null
              const lastArea = m.scope.length <= 1
              return (
                <Button
                  size="small"
                  variant="transparent"
                  disabled={busy || lastArea}
                  title={
                    lastArea
                      ? "Their only area — change their access in Access Scope instead."
                      : undefined
                  }
                  onClick={() =>
                    void setAreas(m, m.scope.filter((s) => s.id !== node.id).map((s) => s.id))
                  }
                >
                  Remove
                </Button>
              )
            },
          }),
        ]
      : []),
  ]

  const onTeam = new Set((members ?? []).map((m) => m.user_id))
  const candidates = everyone.filter(
    (m) => m.role && m.user_id !== undefined && (!onTeam.has(m.user_id) || m.relation === "project")
  )

  return (
    <div className="flex flex-col gap-3">
      {mayAssign && candidates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Select value={pick} onValueChange={setPick}>
            <Select.Trigger className="w-80">
              <Select.Value placeholder="Add a person to this area…" />
            </Select.Trigger>
            <Select.Content>
              {candidates.map((m) => (
                <Select.Item key={m.user_id} value={m.user_id}>
                  {m.name ?? m.email} · {m.role}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
          <Button
            size="small"
            disabled={!pick || busy}
            onClick={() => {
              const person = everyone.find((m) => m.user_id === pick)
              if (person) void setAreas(person, [...person.scope.map((s) => s.id), node.id])
            }}
          >
            Add
          </Button>
          <Text size="xsmall" className="text-ui-fg-subtle">
            Their role must allow {KIND_LABEL[node.kind]} level — the server refuses otherwise.
          </Text>
        </div>
      )}
      <WmsGrid
        rows={members ?? []}
        loading={members === null}
        columns={teamColumns}
        getRowId={(m) => m.user_id}
        searchText={(m) => `${m.name ?? ""} ${m.email} ${m.role_name ?? ""}`}
        searchPlaceholder="Search the team…"
      />
    </div>
  )
}

// ── Drawers ────────────────────────────────────────────────────────────────

interface FormField {
  field: string
  label: string
  required?: boolean
  /** When set, the field is a dropdown of these choices. */
  options?: Array<{ id: string; label: string }>
}

const CreateDrawer = ({
  title,
  note,
  path,
  fields,
  fixed = {},
  onClose,
  onCreated,
}: {
  title: string
  /** A line explaining what happens next (e.g. the approval). */
  note?: string
  path: string
  fields: FormField[]
  /** Values set by the context, not the form (e.g. the parent DMA). */
  fixed?: Record<string, string>
  onClose: () => void
  onCreated: () => void
}) => {
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const missing = fields.some((f) => f.required && !values[f.field]?.trim())

  const save = async () => {
    setSaving(true)
    try {
      const body: Record<string, string> = { ...fixed }
      for (const f of fields) {
        const v = values[f.field]?.trim()
        if (v) body[f.field] = v
      }
      await api(path, { method: "POST", body: JSON.stringify(body) })
      toast.success(`${title.replace(/^New /, "").replace(/ in .*$/, "")} created`)
      onCreated()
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
          <Drawer.Title>{title}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-4">
          {note && <Text size="small" className="text-ui-fg-subtle">{note}</Text>}
          {fields.map((f) => (
            <div key={f.field} className="flex flex-col gap-2">
              <Label htmlFor={`wms-${f.field}`}>
                {f.label}
                {f.required ? " *" : ""}
              </Label>
              {f.options ? (
                <Select
                  value={values[f.field] ?? ""}
                  onValueChange={(v) => setValues((s) => ({ ...s, [f.field]: v }))}
                  disabled={f.options.length === 0}
                >
                  <Select.Trigger id={`wms-${f.field}`}>
                    <Select.Value
                      placeholder={
                        f.options.length ? `Choose a ${f.label}` : `No ${f.label.toLowerCase()}s in this area`
                      }
                    />
                  </Select.Trigger>
                  <Select.Content>
                    {f.options.map((o) => (
                      <Select.Item key={o.id} value={o.id}>
                        {o.label}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              ) : (
                <Input
                  id={`wms-${f.field}`}
                  value={values[f.field] ?? ""}
                  onChange={(e) => setValues((s) => ({ ...s, [f.field]: e.target.value }))}
                />
              )}
            </div>
          ))}
        </Drawer.Body>
        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} isLoading={saving} disabled={missing}>
            Create
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

const RenameDrawer = ({
  node,
  path,
  onClose,
  onSaved,
}: {
  node: NetworkNode
  path: string
  onClose: () => void
  onSaved: () => void
}) => {
  const [name, setName] = useState(node.name)
  const [nameHi, setNameHi] = useState(node.name_hi ?? "")
  const [code, setCode] = useState(node.code)
  const [saving, setSaving] = useState(false)
  // DMA and Sub-DMA codes can change until something sits under them; the
  // server refuses a locked one (BR-H-09).
  const codeEditable = node.kind === "dma" || node.kind === "sub_dma"
  const save = async () => {
    setSaving(true)
    try {
      await api(path, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          name_hi: nameHi.trim() || null,
          ...(codeEditable && code.trim() !== node.code ? { code: code.trim() } : {}),
        }),
      })
      toast.success("Saved")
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
          <Drawer.Title>Edit {node.code}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-2">
          {codeEditable && (
            <>
              <Label htmlFor="wms-recode">Code</Label>
              <Input id="wms-recode" value={code} onChange={(e) => setCode(e.target.value)} />
              <Text size="xsmall" className="text-ui-fg-subtle">
                The code is locked once anything sits under it.
              </Text>
            </>
          )}
          <Label htmlFor="wms-rename">Name (English)</Label>
          <Input id="wms-rename" value={name} onChange={(e) => setName(e.target.value)} />
          <Label htmlFor="wms-rename-hi">Name (Hindi)</Label>
          <Input id="wms-rename-hi" value={nameHi} onChange={(e) => setNameHi(e.target.value)} />
          {node.kind === "circle" && node.status === "approved" && (
            <Text size="xsmall" className="text-ui-fg-subtle">
              The Circle is approved: its code and ULB list are locked; names can still change.
            </Text>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} isLoading={saving} disabled={!name.trim()}>
            Save
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

/** Send a submitted Circle back (with a reason), or turn down a ULB addition. */
const RejectDrawer = ({
  item,
  onClose,
  onDone,
}: {
  item: NetworkNode
  onClose: () => void
  onDone: () => void
}) => {
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)
  const isCircle = item.kind === "circle"
  const save = async () => {
    setSaving(true)
    try {
      await api(`/admin/wms/${isCircle ? "circles" : "ulbs"}/${item.id}/reject`, {
        method: "POST",
        body: JSON.stringify(isCircle ? { reason: reason.trim() } : {}),
      })
      toast.success(isCircle ? "Sent back to draft" : "ULB addition turned down")
      onDone()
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
          <Drawer.Title>
            {isCircle ? `Send ${item.code} back` : `Turn down ULB ${item.code}`}
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-2">
          {isCircle ? (
            <>
              <Label htmlFor="wms-reject">Reason (shown to the maker)</Label>
              <Textarea id="wms-reject" value={reason} onChange={(e) => setReason(e.target.value)} />
            </>
          ) : (
            <Text size="small">The ULB is removed; the approved Circle stays as it was.</Text>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} isLoading={saving} disabled={isCircle && !reason.trim()}>
            {isCircle ? "Send back" : "Turn down"}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

export const config = defineRouteConfig({
  label: "Water Network",
  icon: BuildingStorefront,
})

const WaterNetworkPageGated = () => (
  <ModuleGate resource="wms_dma" label="Water Network">
    <WaterNetworkPage />
  </ModuleGate>
)

export default WaterNetworkPageGated
