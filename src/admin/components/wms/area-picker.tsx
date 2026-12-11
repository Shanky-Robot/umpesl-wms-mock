import { Badge, Checkbox, Text, toast } from "@medusajs/ui"
import { useEffect, useState } from "react"

import {
  KIND_LABEL,
  loadNetwork,
  nodesUnder,
  statusBadge,
  type Network,
  type NetworkNode,
  type RoleLevel,
} from "../../lib/wms"

/**
 * Pick where in the Project someone works: the whole Project, or a set of
 * Circles, ULBs, DMAs and Sub-DMAs. Ticking a node covers everything under
 * it (shown ticked and locked). Only the levels the chosen ROLE allows can
 * be ticked (SRS §4), only nodes the viewer can act on are offered, and
 * pending ULBs cannot take people — the server checks every choice again.
 *
 * `value` holds node ids; an empty list means the whole Project.
 */
export const AreaPicker = ({
  value,
  onChange,
  levels,
  disabled = false,
}: {
  value: string[]
  onChange: (nodeIds: string[]) => void
  /** The levels the role can be assigned at; "project" offers the whole Project. */
  levels: RoleLevel[]
  disabled?: boolean
}) => {
  const [network, setNetwork] = useState<Network | null>(null)

  useEffect(() => {
    let cancelled = false
    loadNetwork()
      .then((n) => !cancelled && setNetwork(n))
      .catch((error: Error) => toast.error(error.message))
    return () => {
      cancelled = true
    }
  }, [])

  if (!network) {
    return <Text size="small" className="text-ui-fg-subtle">Loading the network…</Text>
  }

  const allowed = new Set(levels.map((l) => l.level))
  const byId = new Map(network.nodes.map((n) => [n.id, n]))
  const selected = new Set(value)
  const chosenPaths = value.map((id) => byId.get(id)?.scope_path).filter((p): p is string => !!p)
  const coveredByOther = (node: NetworkNode) =>
    chosenPaths.some((p) => node.scope_path.startsWith(`${p}/`))

  const toggle = (node: NetworkNode, on: boolean) => {
    const next = new Set(selected)
    if (on) {
      next.add(node.id)
      // A node covers everything under it.
      for (const below of nodesUnder(network, node.scope_path)) {
        if (below.id !== node.id) next.delete(below.id)
      }
    } else {
      next.delete(node.id)
    }
    onChange([...next])
  }

  const renderLevel = (path: string, depth: number) =>
    (network.children.get(path) ?? []).map((node) => {
      const covered = coveredByOther(node)
      const pending = node.kind === "ulb" && node.status !== "active"
      const tickable = allowed.has(node.kind) && node.in_scope && !pending && !covered
      const badge = statusBadge(node)
      return (
        <div key={node.id} className="flex flex-col gap-1">
          <label
            className="flex items-center gap-2"
            style={{ marginLeft: depth * 20 }}
            title={!allowed.has(node.kind) ? `This role cannot be assigned at ${KIND_LABEL[node.kind]} level` : undefined}
          >
            <Checkbox
              checked={selected.has(node.id) || covered}
              disabled={disabled || !tickable}
              onCheckedChange={(on) => toggle(node, on === true)}
            />
            <span className="text-ui-fg-muted shrink-0 rounded border px-1 text-[10px] uppercase leading-4">
              {KIND_LABEL[node.kind]}
            </span>
            <span className={tickable || covered || selected.has(node.id) ? "text-sm" : "text-ui-fg-muted text-sm"}>
              {node.code} — {node.name}
            </span>
            {badge && (
              <Badge size="2xsmall" color={badge.color}>
                {badge.label}
              </Badge>
            )}
          </label>
          {renderLevel(node.scope_path, depth + 1)}
        </div>
      )
    })

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      {allowed.has("project") && (
        <label className="flex items-center gap-2">
          <Checkbox
            checked={value.length === 0}
            disabled={disabled}
            onCheckedChange={(on) => on && onChange([])}
          />
          <span className="text-sm font-medium">Whole Project</span>
        </label>
      )}
      <div className="flex flex-col gap-1 border-t pt-2">{renderLevel("", 0)}</div>
      {network.nodes.length === 0 && (
        <Text size="small" className="text-ui-fg-subtle">No Circles set up yet.</Text>
      )}
      <Text size="xsmall" className="text-ui-fg-subtle">
        This role can be assigned at: {levels.map((l) => l.label).join(", ") || "—"}.
        {value.length > 0 ? " They will see only the ticked areas and everything under them." : ""}
      </Text>
    </div>
  )
}
