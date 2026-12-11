import { Label, Select, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"

import { api, type AssignableRole } from "../../lib/wms"
import { AreaPicker } from "./area-picker"

/** A role and the nodes it is given at (node ids, never paths). */
export interface RoleScopeValue {
  role?: string
  node_ids: string[]
}

/**
 * Choose a person's role in the Project and where it applies. Only roles the
 * viewer may give are offered (`/admin/me/assignable-roles`), and the area
 * picker allows only the levels of the chosen role — the server applies the
 * same SRS rules (E-RA-01 / 02 / 03, BR-P-07) and reports any it refuses.
 *
 * @param projectOnly - The viewer has no network to pick from (a platform
 *   administrator without a membership): only Project-level roles.
 */
export const RoleScopeFields = ({
  value,
  onChange,
  projectOnly = false,
}: {
  value: RoleScopeValue
  onChange: (value: RoleScopeValue) => void
  projectOnly?: boolean
}) => {
  const [roles, setRoles] = useState<AssignableRole[] | null>(null)

  useEffect(() => {
    api<{ roles: AssignableRole[] }>("/admin/me/assignable-roles")
      .then((b) =>
        setRoles(projectOnly ? b.roles.filter((r) => r.levels.some((l) => l.level === "project")) : b.roles)
      )
      .catch(() => setRoles([]))
  }, [projectOnly])

  if (!roles) return null
  if (roles.length === 0) {
    return (
      <Text size="small" className="text-ui-fg-subtle">
        You cannot give people a role in this Project.
      </Text>
    )
  }
  const role = roles.find((r) => r.code === value.role)
  const levels = projectOnly ? role?.levels.filter((l) => l.level === "project") ?? [] : role?.levels ?? []

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Label>Role in this Project</Label>
        <Select
          value={value.role ?? ""}
          onValueChange={(code) => onChange({ role: code, node_ids: [] })}
        >
          <Select.Trigger>
            <Select.Value placeholder="Choose a role" />
          </Select.Trigger>
          <Select.Content>
            {roles.map((r) => (
              <Select.Item key={r.code} value={r.code}>
                {r.name} — {r.levels.map((l) => l.label).join(" / ")}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
        {role && (
          <Text size="xsmall" className="text-ui-fg-subtle">
            {role.description}
            {role.single ? " · exactly one area" : ""}
            {role.multi_ulb ? " · may cover several ULBs" : " · one ULB only"}
          </Text>
        )}
      </div>
      {role && !projectOnly && (
        <div className="flex flex-col gap-1">
          <Label>Where</Label>
          <AreaPicker value={value.node_ids} onChange={(node_ids) => onChange({ ...value, node_ids })} levels={levels} />
        </div>
      )}
    </div>
  )
}
