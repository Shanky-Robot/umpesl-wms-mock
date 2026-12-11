/**
 * Shared client helpers for the UMPESL WMS admin screens (Water Network,
 * Access Scope, the invite drawer, the Project switcher): the API call
 * wrapper, response types and the network loader. Everything the server
 * returns is already confined to the viewer's Project and scope — these
 * helpers only display it.
 */

/** The levels below the Project, top down. */
export type NodeKind = "circle" | "ulb" | "dma" | "sub_dma"

/** How people name each level. */
export const KIND_LABEL: Record<NodeKind, string> = {
  circle: "Circle",
  ulb: "ULB",
  dma: "DMA",
  sub_dma: "Sub-DMA",
}

/** A level a role can be assigned at, as the server names it. */
export interface RoleLevel {
  level: "project" | NodeKind
  label: string
}

/** `GET /admin/me/tenant`. */
export interface TenantContextResponse {
  kind: "tenant" | "none"
  /** A platform administrator (may have no membership — then no data). */
  platform_admin: boolean
  tenant: { id: string; code: string; name: string } | null
  /** Their role in THIS Project. */
  role: { code: string; name: string; levels: RoleLevel[] } | null
  /** Their Circle / ULB / DMA / Sub-DMA nodes; empty = the whole Project. */
  scope: ScopeNodeView[]
}

/** A Project in the switcher (`GET /admin/me/projects`). */
export interface ProjectChoice {
  id: string
  code: string
  name: string
  role: string | null
  role_name: string | null
  current: boolean
}

/** A Project, as listed to the platform administrator. */
export interface TenantOption {
  id: string
  code: string
  name: string
  group_path: string[]
}

/** A role the viewer may give (`GET /admin/me/assignable-roles`). */
export interface AssignableRole {
  code: string
  name: string
  description: string
  levels: RoleLevel[]
  single: boolean
  multi_ulb: boolean
}

/** A node a person is assigned to, with its "Circle › ULB › DMA" label. */
export interface ScopeNodeView {
  id: string
  kind: NodeKind
  code: string
  name: string
  scope_path: string
  label: string
}

/** A network node as listed. `in_scope: false` = shown as context only. */
export interface NetworkNode {
  id: string
  kind: NodeKind
  tenant_id: string
  code: string
  name: string
  scope_path: string
  in_scope: boolean
  /** Circle: draft / submitted / approved. ULB: pending / active. */
  status?: string
  submitted_by?: string | null
  rejection_reason?: string | null
  name_hi?: string | null
  /** DMA / Sub-DMA: the code as typed or imported, when normalising changed it. */
  original_code?: string | null
  description?: string | null
}

/** The viewer's part of the Project, as a tree keyed by parent path. */
export interface Network {
  nodes: NetworkNode[]
  /** Children of a node by its path ("" = the Project). */
  children: Map<string, NetworkNode[]>
}

/** How a member relates to a node (or "area" in the Project-wide list). */
export type TeamRelation = "project" | "assigned" | "inherited" | "below" | "area"

/** `GET /admin/wms/team` member. */
export interface TeamMember {
  user_id: string
  email: string
  name: string | null
  role: string | null
  role_name: string | null
  status: string
  relation: TeamRelation
  scope: ScopeNodeView[]
}

/** Fetch JSON from the admin API; throws with the server's message. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  })
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string }
    message?: string
  }
  if (!res.ok) {
    throw new Error(body.error?.message ?? body.message ?? `Request failed (${res.status})`)
  }
  return body as T
}

/** The path of a node's parent ("" for a Circle, directly under the Project). */
export function parentPath(path: string): string {
  const cut = path.lastIndexOf("/")
  return cut === -1 ? "" : path.slice(0, cut)
}

/** Load every node the viewer can see, as a tree. */
export async function loadNetwork(): Promise<Network> {
  const [circles, ulbs, dmas, subs] = await Promise.all([
    api<{ circles: Omit<NetworkNode, "kind">[] }>("/admin/wms/circles?limit=200"),
    api<{ ulbs: Omit<NetworkNode, "kind">[] }>("/admin/wms/ulbs?limit=200"),
    api<{ dmas: Omit<NetworkNode, "kind">[] }>("/admin/wms/dmas?limit=200"),
    api<{ sub_dmas: Omit<NetworkNode, "kind">[] }>("/admin/wms/sub-dmas?limit=200"),
  ])
  const nodes: NetworkNode[] = [
    ...circles.circles.map((n) => ({ ...n, kind: "circle" as const })),
    ...ulbs.ulbs.map((n) => ({ ...n, kind: "ulb" as const })),
    ...dmas.dmas.map((n) => ({ ...n, kind: "dma" as const })),
    ...subs.sub_dmas.map((n) => ({ ...n, kind: "sub_dma" as const })),
  ]
  const children = new Map<string, NetworkNode[]>()
  for (const node of nodes) {
    const parent = parentPath(node.scope_path)
    children.set(parent, [...(children.get(parent) ?? []), node])
  }
  return { nodes, children }
}

/** Every node at or below `path` (the whole tree for ""). */
export function nodesUnder(network: Network, path: string): NetworkNode[] {
  return network.nodes.filter(
    (n) => path === "" || n.scope_path === path || n.scope_path.startsWith(`${path}/`)
  )
}

/** Human label for a relation badge. */
export const RELATION_LABEL: Record<TeamRelation, string> = {
  assigned: "Assigned here",
  inherited: "From above",
  below: "Below here",
  project: "Whole Project",
  area: "Some areas",
}

/** "Whole Project", or the person's area labels. */
export function describeScope(scope: ScopeNodeView[]): string {
  return scope.length === 0 ? "Whole Project" : scope.map((s) => s.label).join(", ")
}

/** Badge colour and text for a Circle / ULB status. */
export function statusBadge(node: NetworkNode): { color: "grey" | "orange" | "green"; label: string } | null {
  if (node.kind === "circle") {
    if (node.status === "draft") return { color: "grey", label: "Draft" }
    if (node.status === "submitted") return { color: "orange", label: "Awaiting approval" }
    return null
  }
  if (node.kind === "ulb" && node.status === "pending") {
    return { color: "orange", label: "Pending" }
  }
  return null
}
