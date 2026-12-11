import { defineRouteConfig } from "@medusajs/admin-sdk"
import { DocumentText, PlusMini, Trash } from "@medusajs/icons"
import {
  Container,
  Heading,
  Text,
  Button,
  Input,
  Label,
  Switch,
  Badge,
  IconButton,
  toast,
  Toaster,
} from "@medusajs/ui"
import { useEffect, useState } from "react"

interface Section {
  key: string
  label: string
  placeholder: string
}
interface Template {
  id: string
  template_type: string
  name: string
  sections: Section[]
  is_active: boolean
  version: number
}

const typeLabels: Record<string, string> = {
  backend: "Backend",
  frontend: "Frontend",
  bug: "Bug",
  enhancement: "Enhancement",
  change_request: "Change Request",
}

const TemplatesSettingsPage = () => {
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingType, setSavingType] = useState<string | null>(null)

  const fetchTemplates = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/admin/mimir/templates")
      const data = await res.json()
      if (!res.ok) {
        setError(data.message || data.error || `Error ${res.status}`)
        return
      }
      setTemplates(
        (data.templates || []).map((t: Template) => ({
          ...t,
          sections: Array.isArray(t.sections) ? t.sections : [],
        }))
      )
    } catch (err) {
      console.error("Failed to load templates:", err)
      setError("Failed to load templates. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchTemplates()
  }, [])

  const patch = (type: string, next: Partial<Template>) =>
    setTemplates((prev) =>
      prev.map((t) => (t.template_type === type ? { ...t, ...next } : t))
    )

  const patchSection = (type: string, idx: number, next: Partial<Section>) =>
    setTemplates((prev) =>
      prev.map((t) =>
        t.template_type === type
          ? {
              ...t,
              sections: t.sections.map((s, i) => (i === idx ? { ...s, ...next } : s)),
            }
          : t
      )
    )

  const addSection = (type: string) =>
    setTemplates((prev) =>
      prev.map((t) =>
        t.template_type === type
          ? { ...t, sections: [...t.sections, { key: "", label: "", placeholder: "" }] }
          : t
      )
    )

  const removeSection = (type: string, idx: number) =>
    setTemplates((prev) =>
      prev.map((t) =>
        t.template_type === type
          ? { ...t, sections: t.sections.filter((_, i) => i !== idx) }
          : t
      )
    )

  const handleSave = async (t: Template) => {
    setSavingType(t.template_type)
    try {
      const res = await fetch(`/admin/mimir/templates/${t.template_type}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: t.name,
          is_active: t.is_active,
          sections: t.sections
            .filter((s) => s.key && s.label)
            .map((s) => ({
              key: s.key,
              label: s.label,
              placeholder: s.placeholder || "",
            })),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to save")
      toast.success(`${typeLabels[t.template_type] || t.template_type} template saved`)
      fetchTemplates()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSavingType(null)
    }
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />
      <div className="px-6 py-4">
        <Heading level="h1">Mimir Task Templates</Heading>
        <Text className="text-ui-fg-subtle">
          Description templates injected into the decomposer prompt. Editing a
          template flows into future decompositions — no redeploy needed.
        </Text>
      </div>

      {loading ? (
        <div className="px-6 py-6">
          <Text className="text-ui-fg-subtle">Loading…</Text>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Text className="text-ui-fg-error mb-2">{error}</Text>
          <Button variant="secondary" onClick={fetchTemplates}>
            Retry
          </Button>
        </div>
      ) : (
        templates.map((t) => (
          <div key={t.id} className="px-6 py-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Badge color="blue">{typeLabels[t.template_type] || t.template_type}</Badge>
                <Text className="text-ui-fg-muted text-sm">v{t.version}</Text>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={t.is_active}
                  onCheckedChange={(c) => patch(t.template_type, { is_active: c })}
                />
                <Label>Active</Label>
              </div>
            </div>

            <div className="mb-3">
              <Label>Template Name</Label>
              <Input
                value={t.name}
                onChange={(e) => patch(t.template_type, { name: e.target.value })}
              />
            </div>

            <Label>Sections</Label>
            <div className="mt-1 space-y-2">
              {t.sections.map((s, i) => (
                <div key={i} className="flex items-end gap-2">
                  <div className="flex-1">
                    <Text size="small" className="text-ui-fg-muted">
                      Key
                    </Text>
                    <Input
                      value={s.key}
                      onChange={(e) => patchSection(t.template_type, i, { key: e.target.value })}
                      placeholder="overview"
                    />
                  </div>
                  <div className="flex-1">
                    <Text size="small" className="text-ui-fg-muted">
                      Label
                    </Text>
                    <Input
                      value={s.label}
                      onChange={(e) =>
                        patchSection(t.template_type, i, { label: e.target.value })
                      }
                      placeholder="Overview"
                    />
                  </div>
                  <div className="flex-[2]">
                    <Text size="small" className="text-ui-fg-muted">
                      Placeholder
                    </Text>
                    <Input
                      value={s.placeholder}
                      onChange={(e) =>
                        patchSection(t.template_type, i, { placeholder: e.target.value })
                      }
                      placeholder="Guidance for this section..."
                    />
                  </div>
                  <IconButton
                    variant="transparent"
                    onClick={() => removeSection(t.template_type, i)}
                  >
                    <Trash />
                  </IconButton>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between">
              <Button
                variant="transparent"
                onClick={() => addSection(t.template_type)}
              >
                <PlusMini />
                Add Section
              </Button>
              <Button
                variant="primary"
                onClick={() => handleSave(t)}
                disabled={savingType === t.template_type}
              >
                {savingType === t.template_type ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        ))
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Mimir Templates",
  icon: DocumentText,
})

export default TemplatesSettingsPage
