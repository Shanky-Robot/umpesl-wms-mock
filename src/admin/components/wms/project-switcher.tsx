import { Badge, Select, Text, toast } from "@medusajs/ui"
import { useEffect, useState } from "react"

import { api, describeScope, type ProjectChoice, type TenantContextResponse } from "../../lib/wms"

/**
 * The Project drop-down (SRS BR-T-07): one sign-in, a membership per
 * Project. Lists only Projects where the viewer has an active membership,
 * with their role in each; choosing one switches role and scope with it.
 *
 * The choice is remembered on the server, so the page reloads to fetch
 * everything again in the new Project.
 */
export const ProjectSwitcher = ({ context }: { context: TenantContextResponse | null }) => {
  const [projects, setProjects] = useState<ProjectChoice[] | null>(null)
  const [switching, setSwitching] = useState(false)

  useEffect(() => {
    api<{ projects: ProjectChoice[] }>("/admin/me/projects")
      .then((b) => setProjects(b.projects))
      .catch(() => setProjects([]))
  }, [])

  if (!context) return null
  if (context.kind === "none" || !context.tenant) {
    return (
      <Badge color="red">
        {context.platform_admin
          ? "Platform administrator — no Project membership, so no Project data. A Super Admin membership gives access."
          : "You do not have access to a project. Contact your administrator."}
      </Badge>
    )
  }

  const choose = async (tenantId: string) => {
    if (tenantId === context.tenant?.id) return
    setSwitching(true)
    try {
      await api("/admin/me/projects", { method: "POST", body: JSON.stringify({ tenant_id: tenantId }) })
      window.location.reload()
    } catch (error) {
      toast.error((error as Error).message)
      setSwitching(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {projects && projects.length > 1 ? (
        <Select value={context.tenant.id} onValueChange={(id) => void choose(id)} disabled={switching}>
          <Select.Trigger className="w-64" aria-label="Project">
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            {projects.map((p) => (
              <Select.Item key={p.id} value={p.id}>
                {p.name}
                {p.role ? ` · ${p.role}` : ""}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      ) : (
        <Badge color="blue">Project: {context.tenant.name}</Badge>
      )}
      {context.role && <Badge color="purple">{context.role.name}</Badge>}
      <Badge color={context.scope.length ? "orange" : "green"}>{describeScope(context.scope)}</Badge>
      {context.role && (
        <Text size="small" className="text-ui-fg-subtle">
          Role levels: {context.role.levels.map((l) => l.label).join(", ")}
        </Text>
      )}
    </div>
  )
}
