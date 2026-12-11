import { Label, Select, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"

import { api, type TenantContextResponse, type TenantOption } from "../../lib/wms"
import { RoleScopeFields } from "./role-scope-fields"

/** What the invite sends as `tenancy` (node ids, never paths). */
export interface InviteScopeValue {
  tenant_id?: string
  role?: string
  node_ids: string[]
}

export const EMPTY_INVITE_SCOPE: InviteScopeValue = { node_ids: [] }

/**
 * Invite drawer section: the invitee's role in a Project and where it
 * applies. The inviter can give only what they may give (the server
 * enforces the same rules):
 *
 * - a Project member: a role in THEIR Project, at the levels it allows;
 * - the platform administrator without a membership: a Project-level role
 *   (e.g. the first Project Admin) in any Project;
 * - no role: the invitee gets a sign-in only.
 */
export const InviteScopeFields = ({
  value,
  onChange,
}: {
  value: InviteScopeValue
  onChange: (value: InviteScopeValue) => void
}) => {
  const [context, setContext] = useState<TenantContextResponse | null>(null)
  const [tenants, setTenants] = useState<TenantOption[]>([])

  useEffect(() => {
    api<TenantContextResponse>("/admin/me/tenant")
      .then(async (ctx) => {
        setContext(ctx)
        if (ctx.kind === "none" && ctx.platform_admin) {
          setTenants((await api<{ tenants: TenantOption[] }>("/admin/tenancy/tenants")).tenants)
        }
      })
      .catch(() => setContext(null))
  }, [])

  if (!context) return null
  const platformOnly = context.kind === "none" && context.platform_admin
  if (context.kind === "none" && !platformOnly) return null

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Label>Project access</Label>
        <Text className="text-ui-fg-subtle text-xs">
          {platformOnly
            ? "Choose a Project and a Project-level role, or leave it to give a sign-in only."
            : `Joins ${context.tenant?.name ?? "your Project"} with the role and areas you choose. Leave the role empty for a sign-in only.`}
        </Text>
      </div>
      {platformOnly && (
        <Select
          value={value.tenant_id ?? ""}
          onValueChange={(id) => onChange({ tenant_id: id, node_ids: [] })}
        >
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
      {(!platformOnly || value.tenant_id) && (
        <RoleScopeFields
          value={{ role: value.role, node_ids: value.node_ids }}
          onChange={(v) => onChange({ ...value, role: v.role, node_ids: v.node_ids })}
          projectOnly={platformOnly}
        />
      )}
    </div>
  )
}
