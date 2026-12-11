import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ModuleGate } from "../../../components/permission-gate"
import {
  Container,
  Heading,
  Button,
  Text,
  Input,
  IconButton,
  toast,
  Toaster,
} from "@medusajs/ui"
import { Code, PlusMini, Trash, Pencil, Check, XMark, ArrowPath } from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"

interface TechStack {
  id: string
  name: string
}

const TechStacksPage = () => {
  const [stacks, setStacks] = useState<TechStack[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [search, setSearch] = useState("")
  const [newName, setNewName] = useState("")

  // id of the stack currently being renamed, plus its working value
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState("")

  const fetchStacks = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/admin/mimir/tech-stacks?limit=500")
      const data = await res.json()
      if (!res.ok) {
        setError(data.message || data.error || `Error ${res.status}`)
        return
      }
      setStacks(data.tech_stacks || [])
    } catch (err) {
      console.error("Failed to load tech stacks:", err)
      setError("Failed to load tech stacks. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchStacks()
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return stacks
    return stacks.filter((s) => s.name.toLowerCase().includes(q))
  }, [stacks, search])

  const handleAdd = async () => {
    const name = newName.trim()
    if (!name) return
    setSaving(true)
    try {
      const res = await fetch("/admin/mimir/tech-stacks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to add")
      toast.success(`Added "${data.tech_stack.name}"`)
      setNewName("")
      fetchStacks()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (s: TechStack) => {
    setEditingId(s.id)
    setEditingName(s.name)
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditingName("")
  }

  const handleRename = async (id: string) => {
    const name = editingName.trim()
    if (!name) return
    setSaving(true)
    try {
      const res = await fetch(`/admin/mimir/tech-stacks/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to rename")
      toast.success("Renamed")
      cancelEdit()
      fetchStacks()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (s: TechStack) => {
    if (!window.confirm(`Delete "${s.name}"? Existing skill scores keep their value.`))
      return
    try {
      const res = await fetch(`/admin/mimir/tech-stacks/${s.id}`, { method: "DELETE" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to delete")
      toast.success(`Deleted "${s.name}"`)
      fetchStacks()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Tech Stacks</Heading>
          <Text className="text-ui-fg-subtle">
            The catalogue of technologies selectable on Technology-axis skill scores
          </Text>
        </div>
        <IconButton variant="transparent" onClick={fetchStacks}>
          <ArrowPath />
        </IconButton>
      </div>

      {/* Add new */}
      <div className="flex items-end gap-2 px-6 py-4">
        <div className="flex-1">
          <Input
            placeholder="Add a tech stack, e.g. react"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAdd()
            }}
          />
        </div>
        <Button variant="primary" onClick={handleAdd} disabled={saving || !newName.trim()}>
          <PlusMini />
          Add
        </Button>
      </div>

      {/* Search */}
      <div className="px-6 py-3">
        <Input
          placeholder="Search..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* List */}
      <div className="px-6 py-4">
        {loading ? (
          <Text className="text-ui-fg-subtle">Loading…</Text>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-6">
            <Text className="text-ui-fg-error mb-2">{error}</Text>
            <Button variant="secondary" onClick={fetchStacks}>
              Retry
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <Text className="text-ui-fg-subtle">
            {stacks.length === 0 ? "No tech stacks yet. Add one above." : "No matches."}
          </Text>
        ) : (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between pb-1">
              <Text size="small" className="text-ui-fg-muted">
                {filtered.length} {filtered.length === 1 ? "stack" : "stacks"}
              </Text>
            </div>
            {filtered.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-md border px-3 py-2"
              >
                {editingId === s.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <Input
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleRename(s.id)
                        if (e.key === "Escape") cancelEdit()
                      }}
                      autoFocus
                    />
                    <IconButton
                      variant="transparent"
                      onClick={() => handleRename(s.id)}
                      disabled={saving || !editingName.trim()}
                    >
                      <Check className="text-ui-fg-interactive" />
                    </IconButton>
                    <IconButton variant="transparent" onClick={cancelEdit}>
                      <XMark />
                    </IconButton>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <Code className="text-ui-fg-muted" />
                      <Text className="font-medium">{s.name}</Text>
                    </div>
                    <div className="flex items-center gap-1">
                      <IconButton variant="transparent" onClick={() => startEdit(s)}>
                        <Pencil />
                      </IconButton>
                      <IconButton variant="transparent" onClick={() => handleDelete(s)}>
                        <Trash className="text-ui-fg-error" />
                      </IconButton>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Mimir — Tech Stacks",
  icon: Code,
})

const TechStacksPageGated = () => (
  <ModuleGate resource="mimir_tech_stack" label="Mimir Tech Stacks">
    <TechStacksPage />
  </ModuleGate>
)

export default TechStacksPageGated
