import { MedusaError } from "@medusajs/framework/utils"
import { normalizeScopePaths, scopePathAncestors } from "@cortex/tenancy"

import type { NetworkNodeKind, NodeIdentity, WmsModuleService } from "../../modules/wms"

/**
 * Turning the nodes an admin picks (Circle / ULB / DMA / Sub-DMA ids) into
 * the scope paths `@cortex/tenancy` stores, and back into names for the UI.
 *
 * Paths are always derived from the nodes' own stored paths on the server —
 * a client sends node ids, never paths — and every node must belong to the
 * target person's Project.
 */

/** A scope node as shown to people: "GKP › DEO › DMA-01 — Civil Lines". */
export interface ScopeNodeView {
  id: string
  kind: NetworkNodeKind
  code: string
  name: string
  scope_path: string
  /** Codes from the Circle down to this node, e.g. "GKP › DEO › DMA-01". */
  label: string
}

/**
 * Validate picked node ids for a person in `tenantId` and return their paths.
 *
 * @param wms - The WMS service.
 * @param tenantId - The target person's Project.
 * @param nodeIds - Picked node ids (empty = the whole Project).
 * @returns Normalized scope paths, in the order picked.
 * @throws MedusaError INVALID_DATA for an unknown node or one in another
 *   Project; NOT_ALLOWED for a ULB that is not active yet (DEP-03).
 */
export async function scopePathsForNodes(
  wms: WmsModuleService,
  tenantId: string,
  nodeIds: string[]
): Promise<string[]> {
  const unique = [...new Set(nodeIds)]
  const nodes = await wms.findNetworkNodes(unique)
  const found = new Map(nodes.map((n) => [n.id, n]))
  const unknown = unique.filter((id) => !found.has(id))
  if (unknown.length > 0) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Unknown area: ${unknown.join(", ")}`)
  }
  if (nodes.some((n) => n.tenant_id !== tenantId)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Every area must belong to the person's own Project"
    )
  }
  if (nodes.some((n) => !n.active)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This ULB is pending approval of its Circle: it cannot take users or data yet."
    )
  }
  return unique.map((id) => found.get(id)!.scope_path)
}

/**
 * Describe scope paths as named nodes, with a "Circle › ULB › DMA" label.
 *
 * @param wms - The WMS service.
 * @param paths - Scope paths.
 * @returns One view per path that still names a node.
 */
export async function describeScopePaths(
  wms: WmsModuleService,
  paths: string[]
): Promise<ScopeNodeView[]> {
  if (paths.length === 0) return []
  const all = [...new Set(paths.flatMap((p) => [...scopePathAncestors(p), p]))]
  const byPath = new Map<string, NodeIdentity & { kind: NetworkNodeKind }>(
    (await wms.findNetworkNodesByPath(all)).map((n) => [n.scope_path, n])
  )
  const views: ScopeNodeView[] = []
  for (const path of normalizeScopePaths(paths)) {
    const node = byPath.get(path)
    if (!node) continue
    const label = [...scopePathAncestors(path), path]
      .map((p) => byPath.get(p)?.code ?? "?")
      .join(" › ")
    views.push({
      id: node.id,
      kind: node.kind,
      code: node.code,
      name: node.name,
      scope_path: path,
      label,
    })
  }
  return views
}

/**
 * A function naming a path in messages ("DEO — Deoria"), for the
 * assignment rules. Unknown paths are named by their last id.
 */
export async function scopePathLabeller(
  wms: WmsModuleService,
  paths: string[]
): Promise<(path: string) => string> {
  const views = new Map(
    (await describeScopePaths(wms, paths)).map((v) => [v.scope_path, `${v.code} — ${v.name}`])
  )
  return (path) => views.get(path) ?? path.split("/").pop() ?? path
}
