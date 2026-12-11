import {
  Container,
  Heading,
  Button,
  Text,
  Badge,
  Input,
  Label,
  Select,
  Tabs,
  ProgressAccordion,
  IconButton,
  toast,
  Toaster,
} from "@medusajs/ui"
import type { ProgressStatus } from "@medusajs/ui"
import { ArrowUturnLeft, Trash, PlusMini, Pencil, XMark } from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { SkillRadar, aggregateAxes, RADAR_AXES } from "../../../../components/skill-radar"

interface Developer {
  id: string
  full_name: string
  email: string
  clickup_user_id: string
  github_username: string | null
  current_band: string
  target_band: string
  bootstrap_mode: string
  status: string
  joined_date: string
}

interface SkillScore {
  id: string
  developer_id: string
  axis: string
  tech_stack: string | null
  score: number
  confidence: number
  sample_size: number
  source: string
  last_updated_at: string
}

interface TechStack {
  id: string
  name: string
}

const BANDS: Array<{ value: string; label: string }> = [
  { value: "intern", label: "Intern" },
  { value: "sde1", label: "SDE 1" },
  { value: "sde2", label: "SDE 2" },
  { value: "sde3", label: "SDE 3" },
  { value: "senior_sde", label: "Senior SDE" },
  { value: "tech_lead", label: "Tech Lead" },
  { value: "head_of_eng", label: "Head of Eng" },
  { value: "cto", label: "CTO" },
]

const AXES: Array<{ value: string; label: string }> = [
  { value: "technology", label: "Technology" },
  { value: "project_ownership", label: "Project Ownership" },
  { value: "people_management", label: "People Management" },
  { value: "process_improvement", label: "Process Improvement" },
  { value: "influence", label: "Influence" },
  { value: "soft_communication", label: "Soft / Communication" },
]

const TECHNOLOGY_AXIS = "technology"
// Sentinel for the "no specific stack" option (Radix Select forbids empty values).
const GENERAL_STACK = "__general__"
// Sentinel for the inline "create a new tech stack" option in the stack Select.
const CREATE_STACK = "__create_stack__"

// Confidence ceilings by bootstrap mode — mirrors BOOTSTRAP_CONFIDENCE_CAP in the
// mimir service so the UI can show the developer's actual cap.
const CONFIDENCE_CAP: Record<string, number> = {
  new_hire: 0.4,
  existing_no_data: 0.6,
  existing_with_history: 1.0,
}

const SOURCE_LABELS: Record<string, string> = {
  manual_entry: "Manual Entry",
  github_signal: "GitHub Signal",
  task_completion: "Task Completion",
  sprint_outcome: "Sprint Outcome",
}

const statusColors: Record<string, "green" | "orange" | "grey"> = {
  active: "green",
  on_leave: "orange",
  deactivated: "grey",
}

const axisLabel = (axis: string) => AXES.find((a) => a.value === axis)?.label || axis

// 0–5 score → a fill colour. Red < 2.5, amber < 3.5, green ≥ 3.5.
const scoreColor = (score: number): string => {
  if (score < 2.5) return "rgb(225 29 72)" // rose-600
  if (score < 3.5) return "rgb(217 119 6)" // amber-600
  return "rgb(5 150 105)" // emerald-600
}

const relativeTime = (iso: string): string => {
  if (!iso) return ""
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ""
  const diffMs = Date.now() - then
  const day = 24 * 60 * 60 * 1000
  const days = Math.floor(diffMs / day)
  if (days <= 0) return "today"
  if (days === 1) return "yesterday"
  if (days < 30) return `${days}d ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo ago`
  return `${Math.floor(months / 12)}y ago`
}

const emptyForm = {
  axis: TECHNOLOGY_AXIS,
  tech_stack: GENERAL_STACK,
  score: "3",
  confidence: "0.5",
  source: "manual_entry",
  sample_size: "0",
}

// A single score card inside an axis accordion section.
const ScoreCard = ({
  score,
  onEdit,
  onDelete,
}: {
  score: SkillScore
  onEdit: () => void
  onDelete: () => void
}) => {
  const pct = Math.max(0, Math.min(100, (score.score / 5) * 100))
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <Text className="font-medium">{score.tech_stack || "General"}</Text>
          <Text size="small" className="text-ui-fg-muted">
            {SOURCE_LABELS[score.source] || score.source.replace(/_/g, " ")}
            {" · "}updated {relativeTime(score.last_updated_at)}
          </Text>
        </div>
        <div className="flex items-center gap-1">
          <IconButton size="small" variant="transparent" onClick={onEdit}>
            <Pencil />
          </IconButton>
          <IconButton size="small" variant="transparent" onClick={onDelete}>
            <Trash className="text-ui-fg-error" />
          </IconButton>
        </div>
      </div>

      {/* Score bar */}
      <div className="mb-2 flex items-center gap-2">
        <div className="bg-ui-bg-subtle h-2 flex-1 overflow-hidden rounded-full">
          <div
            className="h-full rounded-full"
            style={{ width: `${pct}%`, backgroundColor: scoreColor(score.score) }}
          />
        </div>
        <Text size="small" className="w-10 text-right font-medium">
          {score.score.toFixed(1)}
        </Text>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge size="2xsmall" color={score.confidence >= 0.6 ? "green" : "orange"}>
          {Math.round(score.confidence * 100)}% confidence
        </Badge>
        {score.sample_size > 0 ? (
          <Badge size="2xsmall" color="blue">
            {score.sample_size} sample{score.sample_size === 1 ? "" : "s"}
          </Badge>
        ) : (
          <Badge size="2xsmall" color="grey">
            seeded · no data
          </Badge>
        )}
      </div>
    </div>
  )
}

const DeveloperDetailPage = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const [dev, setDev] = useState<Developer | null>(null)
  const [scores, setScores] = useState<SkillScore[]>([])
  const [techStacks, setTechStacks] = useState<TechStack[]>([])
  // Tech stacks picked for a NEW technology-axis score (bulk add → one score
  // per stack). Shown as removable badges. Editing an existing score stays
  // single-stack (a row is one stack) and uses form.tech_stack instead.
  const [selectedStacks, setSelectedStacks] = useState<string[]>([])
  // Inline "create a new tech stack" row (revealed from the stack Select).
  const [creatingStack, setCreatingStack] = useState(false)
  const [newStackName, setNewStackName] = useState("")
  const [savingStack, setSavingStack] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Editable profile fields
  const [edit, setEdit] = useState<Partial<Developer>>({})

  // Add / edit skill-score form. editingId != null → editing an existing row.
  const [form, setForm] = useState({ ...emptyForm })
  const [editingId, setEditingId] = useState<string | null>(null)

  const fetchAll = async () => {
    setLoading(true)
    setError(null)
    try {
      const [devRes, scoreRes, stackRes] = await Promise.all([
        fetch(`/admin/mimir/developers/${id}`),
        fetch(`/admin/mimir/skill-scores?developer_id=${id}`),
        fetch(`/admin/mimir/tech-stacks?limit=500`),
      ])
      const devData = await devRes.json()
      if (!devRes.ok) {
        setError(devData.message || devData.error || `Error ${devRes.status}`)
        return
      }
      setDev(devData.developer)
      setEdit(devData.developer)
      if (scoreRes.ok) {
        const s = await scoreRes.json()
        setScores(s.skill_scores || [])
      }
      if (stackRes.ok) {
        const t = await stackRes.json()
        setTechStacks(t.tech_stacks || [])
      }
    } catch (err) {
      console.error("Failed to load developer:", err)
      setError("Failed to load developer. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const handleSaveProfile = async () => {
    setSaving(true)
    try {
      const res = await fetch(`/admin/mimir/developers/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: edit.full_name,
          email: edit.email,
          clickup_user_id: edit.clickup_user_id,
          github_username: edit.github_username || null,
          current_band: edit.current_band,
          target_band: edit.target_band,
          bootstrap_mode: edit.bootstrap_mode,
          status: edit.status,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to update")
      toast.success("Profile updated")
      fetchAll()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!window.confirm("Delete this developer? This cannot be undone.")) return
    try {
      const res = await fetch(`/admin/mimir/developers/${id}`, { method: "DELETE" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to delete")
      toast.success("Developer deleted")
      navigate("/mimir/developers")
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const startEdit = (s: SkillScore) => {
    setEditingId(s.id)
    setSelectedStacks([])
    setCreatingStack(false)
    setNewStackName("")
    setForm({
      axis: s.axis,
      tech_stack: s.tech_stack || GENERAL_STACK,
      score: String(s.score),
      confidence: String(s.confidence),
      source: s.source,
      sample_size: String(s.sample_size),
    })
    // Bring the form into view.
    if (typeof document !== "undefined") {
      document.getElementById("score-form")?.scrollIntoView({ behavior: "smooth" })
    }
  }

  const cancelEdit = () => {
    setEditingId(null)
    setForm({ ...emptyForm })
    setSelectedStacks([])
    setCreatingStack(false)
    setNewStackName("")
  }

  const handleSaveScore = async () => {
    setSaving(true)
    const common = {
      score: Number(form.score),
      confidence: Number(form.confidence),
      source: form.source,
      sample_size: Number(form.sample_size) || 0,
    }
    try {
      let res: Response
      if (editingId) {
        // Edit is single-stack: this row is one axis + one stack.
        const techStack =
          form.axis === TECHNOLOGY_AXIS && form.tech_stack !== GENERAL_STACK
            ? form.tech_stack
            : null
        res = await fetch(`/admin/mimir/skill-scores/${editingId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tech_stack: techStack, ...common }),
        })
      } else {
        // Add: on the technology axis create one score per selected stack
        // (none selected → a single General score); other axes are always a
        // single score with no stack.
        const stacks: Array<string | null> =
          form.axis === TECHNOLOGY_AXIS && selectedStacks.length > 0
            ? selectedStacks
            : [null]
        res = await fetch("/admin/mimir/skill-scores", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            skill_scores: stacks.map((st) => ({
              developer_id: id,
              axis: form.axis,
              tech_stack: st,
              ...common,
            })),
          }),
        })
      }
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to save score")
      const addedCount = editingId ? 1 : selectedStacks.length || 1
      toast.success(
        editingId
          ? "Skill score updated"
          : addedCount > 1
          ? `${addedCount} skill scores added`
          : "Skill score added"
      )
      cancelEdit()
      fetchAll()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  // Select a stack: when editing an existing row it replaces that row's single
  // stack; when adding it appends (deduped) to the bulk-add selection.
  const selectStack = (name: string) => {
    if (editingId) {
      setForm((p) => ({ ...p, tech_stack: name }))
    } else {
      setSelectedStacks((prev) => (prev.includes(name) ? prev : [...prev, name]))
    }
  }

  const removeStack = (name: string) => {
    setSelectedStacks((prev) => prev.filter((n) => n !== name))
  }

  // Create a tech stack inline from the score form's stack selector, then
  // select it. The server normalises the name (trim + lower-case) and 409s on
  // duplicates — in that case we just select the existing normalised name.
  const handleCreateStack = async () => {
    const name = newStackName.trim()
    if (!name) return
    setSavingStack(true)
    try {
      const res = await fetch("/admin/mimir/tech-stacks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      const data = await res.json()
      if (res.ok) {
        const created: TechStack = data.tech_stack
        setTechStacks((prev) =>
          prev.some((t) => t.id === created.id)
            ? prev
            : [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
        )
        selectStack(created.name)
        toast.success(`Added tech stack "${created.name}"`)
      } else if (res.status === 409) {
        // Already in the catalogue — select the normalised name and make sure
        // it's in the loaded list.
        const normalized = name.toLowerCase()
        setTechStacks((prev) =>
          prev.some((t) => t.name === normalized)
            ? prev
            : [...prev, { id: normalized, name: normalized }].sort((a, b) =>
                a.name.localeCompare(b.name)
              )
        )
        selectStack(normalized)
        toast.info("That tech stack already exists — selected it")
      } else {
        throw new Error(data.message || data.error || "Failed to add tech stack")
      }
      setCreatingStack(false)
      setNewStackName("")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSavingStack(false)
    }
  }

  const handleDeleteScore = async (s: SkillScore) => {
    const label = `${axisLabel(s.axis)}${s.tech_stack ? ` · ${s.tech_stack}` : ""}`
    if (!window.confirm(`Delete the "${label}" score?`)) return
    try {
      const res = await fetch(`/admin/mimir/skill-scores/${s.id}`, { method: "DELETE" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to delete")
      toast.success("Skill score deleted")
      if (editingId === s.id) cancelEdit()
      fetchAll()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  // Group scores by axis, preserving the canonical AXES order.
  const grouped = useMemo(() => {
    return AXES.map((a) => {
      const items = scores.filter((s) => s.axis === a.value)
      const avg =
        items.length > 0
          ? items.reduce((sum, s) => sum + s.score, 0) / items.length
          : 0
      const hasObserved = items.some((s) => s.sample_size > 0)
      const status: ProgressStatus =
        items.length === 0
          ? "not-started"
          : hasObserved
          ? "completed"
          : "in-progress"
      return { axis: a, items, avg, status }
    }).filter((g) => g.items.length > 0)
  }, [scores])

  // Confidence-weighted value per axis for the radar.
  const radarValues = useMemo(
    () =>
      aggregateAxes(
        scores.map((s) => ({ axis: s.axis, score: s.score, confidence: s.confidence }))
      ),
    [scores]
  )

  const isTechForm = form.axis === TECHNOLOGY_AXIS
  const confidenceCap = dev ? CONFIDENCE_CAP[dev.bootstrap_mode] ?? 1.0 : 1.0

  if (loading) {
    return (
      <Container className="p-6">
        <Text className="text-ui-fg-subtle">Loading…</Text>
      </Container>
    )
  }
  if (error || !dev) {
    return (
      <Container className="flex flex-col items-center justify-center p-10">
        <Text className="text-ui-fg-error mb-2">{error || "Not found"}</Text>
        <Link to="/mimir/developers">
          <Button variant="secondary">Back to Developers</Button>
        </Link>
      </Container>
    )
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/mimir/developers">
            <Button variant="transparent">
              <ArrowUturnLeft />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Heading level="h1">{dev.full_name}</Heading>
              <Badge color={statusColors[dev.status] || "grey"}>
                {dev.status.replace(/_/g, " ")}
              </Badge>
            </div>
            <Text className="text-ui-fg-subtle">{dev.email}</Text>
          </div>
        </div>
        <Button variant="danger" onClick={handleDelete}>
          <Trash />
          Delete
        </Button>
      </div>

      <div className="px-6 py-4">
        <Tabs defaultValue="profile">
          <Tabs.List>
            <Tabs.Trigger value="profile">Profile</Tabs.Trigger>
            <Tabs.Trigger value="skills">Skill Scores ({scores.length})</Tabs.Trigger>
          </Tabs.List>

          {/* Profile tab */}
          <Tabs.Content value="profile">
            <div className="grid grid-cols-2 gap-4 py-4">
              <div>
                <Label htmlFor="full_name">Full Name</Label>
                <Input
                  id="full_name"
                  value={edit.full_name || ""}
                  onChange={(e) => setEdit((p) => ({ ...p, full_name: e.target.value }))}
                />
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={edit.email || ""}
                  onChange={(e) => setEdit((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div>
                <Label htmlFor="clickup_user_id">ClickUp User ID</Label>
                <Input
                  id="clickup_user_id"
                  value={edit.clickup_user_id || ""}
                  onChange={(e) =>
                    setEdit((p) => ({ ...p, clickup_user_id: e.target.value }))
                  }
                />
              </div>
              <div>
                <Label htmlFor="github_username">GitHub Username</Label>
                <Input
                  id="github_username"
                  value={edit.github_username || ""}
                  onChange={(e) =>
                    setEdit((p) => ({ ...p, github_username: e.target.value }))
                  }
                />
              </div>
              <div>
                <Label htmlFor="current_band">Current Band</Label>
                <Select
                  value={edit.current_band}
                  onValueChange={(v) => setEdit((p) => ({ ...p, current_band: v }))}
                >
                  <Select.Trigger>
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    {BANDS.map((b) => (
                      <Select.Item key={b.value} value={b.value}>
                        {b.label}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </div>
              <div>
                <Label htmlFor="target_band">Target Band</Label>
                <Select
                  value={edit.target_band}
                  onValueChange={(v) => setEdit((p) => ({ ...p, target_band: v }))}
                >
                  <Select.Trigger>
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    {BANDS.map((b) => (
                      <Select.Item key={b.value} value={b.value}>
                        {b.label}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </div>
              <div>
                <Label htmlFor="status">Status</Label>
                <Select
                  value={edit.status}
                  onValueChange={(v) => setEdit((p) => ({ ...p, status: v }))}
                >
                  <Select.Trigger>
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="active">Active</Select.Item>
                    <Select.Item value="on_leave">On Leave</Select.Item>
                    <Select.Item value="deactivated">Deactivated</Select.Item>
                  </Select.Content>
                </Select>
              </div>
            </div>
            <div className="flex justify-end pb-2">
              <Button variant="primary" onClick={handleSaveProfile} disabled={saving}>
                {saving ? "Saving..." : "Save Profile"}
              </Button>
            </div>
          </Tabs.Content>

          {/* Skill scores tab */}
          <Tabs.Content value="skills">
            <div className="py-4">
              {/* Radar overview */}
              <div className="mb-6 flex flex-col items-center gap-6 rounded-lg border p-4 md:flex-row md:items-center md:justify-around">
                <SkillRadar values={radarValues} size={260} showValues />
                <div className="grid w-full max-w-sm grid-cols-1 gap-2 sm:grid-cols-2">
                  {RADAR_AXES.map((a) => (
                    <div
                      key={a.value}
                      className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5"
                    >
                      <Text size="small" className="text-ui-fg-subtle">
                        {a.label}
                      </Text>
                      <Text size="small" className="font-medium">
                        {(radarValues[a.value] ?? 0).toFixed(1)}
                      </Text>
                    </div>
                  ))}
                </div>
              </div>

              {grouped.length === 0 ? (
                <Text className="text-ui-fg-subtle">No skill scores yet.</Text>
              ) : (
                <ProgressAccordion
                  type="multiple"
                  defaultValue={grouped.map((g) => g.axis.value)}
                  className="rounded-lg border"
                >
                  {grouped.map((g) => (
                    <ProgressAccordion.Item key={g.axis.value} value={g.axis.value}>
                      <ProgressAccordion.Header status={g.status}>
                        <div className="flex flex-1 items-center justify-between">
                          <span>{g.axis.label}</span>
                          <div className="mr-2 flex items-center gap-2">
                            <Badge size="2xsmall" color="grey">
                              {g.items.length}
                            </Badge>
                            <Text size="small" className="text-ui-fg-subtle">
                              avg {g.avg.toFixed(1)}
                            </Text>
                          </div>
                        </div>
                      </ProgressAccordion.Header>
                      <ProgressAccordion.Content>
                        <div className="grid grid-cols-1 gap-2 pb-4 md:grid-cols-2">
                          {g.items.map((s) => (
                            <ScoreCard
                              key={s.id}
                              score={s}
                              onEdit={() => startEdit(s)}
                              onDelete={() => handleDeleteScore(s)}
                            />
                          ))}
                        </div>
                      </ProgressAccordion.Content>
                    </ProgressAccordion.Item>
                  ))}
                </ProgressAccordion>
              )}

              {/* Add / edit score */}
              <div id="score-form" className="mt-6 rounded-lg border p-4">
                <div className="mb-3 flex items-center justify-between">
                  <Heading level="h3">
                    {editingId
                      ? `Edit ${axisLabel(form.axis)} Score`
                      : "Add Score"}
                  </Heading>
                  {editingId && (
                    <Button variant="secondary" size="small" onClick={cancelEdit}>
                      <XMark />
                      Cancel
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <div>
                    <Label>Axis</Label>
                    <Select
                      value={form.axis}
                      disabled={!!editingId}
                      onValueChange={(v) => {
                        // Reset stack selections + close any inline-create row
                        // when the axis changes.
                        setCreatingStack(false)
                        setNewStackName("")
                        setSelectedStacks([])
                        setForm((p) => ({
                          ...p,
                          axis: v,
                          tech_stack: GENERAL_STACK,
                        }))
                      }}
                    >
                      <Select.Trigger>
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Content>
                        {AXES.map((a) => (
                          <Select.Item key={a.value} value={a.value}>
                            {a.label}
                          </Select.Item>
                        ))}
                      </Select.Content>
                    </Select>
                  </div>

                  {/* Tech stack — technology axis only, sourced from the
                      catalogue. Editing a row is single-stack; adding a new
                      score lets you pick multiple stacks (one score each). */}
                  {isTechForm && (
                    <div className={editingId ? undefined : "col-span-2 md:col-span-3"}>
                      <Label>{editingId ? "Tech Stack" : "Tech Stacks"}</Label>
                      {creatingStack ? (
                        // Inline creation row — reveals from the "Create new…"
                        // option below. Enter saves, Escape cancels.
                        <div className="flex items-center gap-2">
                          <Input
                            autoFocus
                            placeholder="New tech stack name"
                            value={newStackName}
                            onChange={(e) => setNewStackName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault()
                                handleCreateStack()
                              } else if (e.key === "Escape") {
                                setCreatingStack(false)
                                setNewStackName("")
                              }
                            }}
                          />
                          <Button
                            variant="secondary"
                            size="small"
                            onClick={handleCreateStack}
                            disabled={savingStack || !newStackName.trim()}
                          >
                            {savingStack ? "Adding…" : "Add"}
                          </Button>
                          <IconButton
                            size="small"
                            variant="transparent"
                            onClick={() => {
                              setCreatingStack(false)
                              setNewStackName("")
                            }}
                          >
                            <XMark />
                          </IconButton>
                        </div>
                      ) : editingId ? (
                        // Edit mode — single stack for this row.
                        <Select
                          value={form.tech_stack}
                          onValueChange={(v) => {
                            if (v === CREATE_STACK) {
                              setCreatingStack(true)
                              setNewStackName("")
                              return
                            }
                            setForm((p) => ({ ...p, tech_stack: v }))
                          }}
                        >
                          <Select.Trigger>
                            <Select.Value placeholder="Select a stack" />
                          </Select.Trigger>
                          <Select.Content>
                            <Select.Item value={GENERAL_STACK}>
                              General (no specific stack)
                            </Select.Item>
                            {techStacks.map((t) => (
                              <Select.Item key={t.id} value={t.name}>
                                {t.name}
                              </Select.Item>
                            ))}
                            <Select.Item value={CREATE_STACK}>
                              + Create new tech stack…
                            </Select.Item>
                          </Select.Content>
                        </Select>
                      ) : (
                        // Add mode — multi-select. The picker keeps an empty
                        // value so it always shows the placeholder and can add
                        // repeatedly; picks render as removable badges below.
                        <>
                          <Select
                            value=""
                            onValueChange={(v) => {
                              if (v === CREATE_STACK) {
                                setCreatingStack(true)
                                setNewStackName("")
                                return
                              }
                              selectStack(v)
                            }}
                          >
                            <Select.Trigger>
                              <Select.Value placeholder="Add a stack…" />
                            </Select.Trigger>
                            <Select.Content>
                              {techStacks
                                .filter((t) => !selectedStacks.includes(t.name))
                                .map((t) => (
                                  <Select.Item key={t.id} value={t.name}>
                                    {t.name}
                                  </Select.Item>
                                ))}
                              <Select.Item value={CREATE_STACK}>
                                + Create new tech stack…
                              </Select.Item>
                            </Select.Content>
                          </Select>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {selectedStacks.length === 0 ? (
                              <Text size="small" className="text-ui-fg-subtle">
                                No stacks selected — saved as a General technology score.
                              </Text>
                            ) : (
                              selectedStacks.map((name) => (
                                <Badge
                                  key={name}
                                  size="small"
                                  className="flex items-center gap-1"
                                >
                                  {name}
                                  <button
                                    type="button"
                                    aria-label={`Remove ${name}`}
                                    className="text-ui-fg-muted hover:text-ui-fg-base"
                                    onClick={() => removeStack(name)}
                                  >
                                    <XMark className="h-3 w-3" />
                                  </button>
                                </Badge>
                              ))
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  <div>
                    <Label>Score (0–5)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="5"
                      step="0.5"
                      value={form.score}
                      onChange={(e) => setForm((p) => ({ ...p, score: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label>Confidence (0–1)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="1"
                      step="0.1"
                      value={form.confidence}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, confidence: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <Label>Source</Label>
                    <Select
                      value={form.source}
                      onValueChange={(v) => setForm((p) => ({ ...p, source: v }))}
                    >
                      <Select.Trigger>
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Content>
                        <Select.Item value="manual_entry">Manual Entry</Select.Item>
                        <Select.Item value="github_signal">GitHub Signal</Select.Item>
                        <Select.Item value="task_completion">Task Completion</Select.Item>
                        <Select.Item value="sprint_outcome">Sprint Outcome</Select.Item>
                      </Select.Content>
                    </Select>
                  </div>
                  <div>
                    <Label>Sample Size</Label>
                    <Input
                      type="number"
                      min="0"
                      value={form.sample_size}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, sample_size: e.target.value }))
                      }
                    />
                  </div>
                </div>
                <div className="mt-3 flex justify-end">
                  <Button
                    variant={editingId ? "primary" : "secondary"}
                    onClick={handleSaveScore}
                    disabled={saving}
                  >
                    {!editingId && <PlusMini />}
                    {editingId ? "Save Changes" : "Add Score"}
                  </Button>
                </div>
                <Text size="small" className="text-ui-fg-muted mt-2">
                  Confidence is capped at {Math.round(confidenceCap * 100)}% for this
                  developer’s bootstrap mode ({dev.bootstrap_mode.replace(/_/g, " ")}).
                </Text>
              </div>
            </div>
          </Tabs.Content>
        </Tabs>
      </div>
    </Container>
  )
}

export default DeveloperDetailPage
