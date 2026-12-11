import {
  Container,
  Heading,
  Text,
  Badge,
  Button,
  IconButton,
  Switch,
  Select,
  Checkbox,
  DropdownMenu,
  Drawer,
  Textarea,
  Input,
  Label,
  toast,
  Toaster,
} from "@medusajs/ui"
import {
  ArrowUturnLeft,
  ArrowPath,
  Trash,
  PlaySolid,
  CheckCircle,
  TriangleRightMini,
  CubeSolid,
  Bolt,
  CheckCircleSolid,
  ChevronDownMini,
  Users,
  Pencil,
  PlusMini,
} from "@medusajs/icons"
import type { ReactNode } from "react"
import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"

// ── Types (mirror the plugin's DecompositionTree) ─────────────────────────────

interface AssigneeSuggestion {
  suggested_assignee_id: string | null
  confidence: number
  rationale: string
  is_stretch: boolean
  alternative_assignees: Array<{ id: string; rationale: string }>
  pm_assignee_id?: string | null
}
interface DecompSubtask {
  name: string
  task_type: string
  description: string
  priority: string
  story_points: number
  components_affected: string[]
  acceptance_criteria: string[]
  tbd_fields: string[]
  assignment?: AssigneeSuggestion
}
interface DecompFeature {
  name: string
  task_type: string
  description: string
  priority: string
  story_points: number
  components_affected: string[]
  acceptance_criteria: string[]
  subtasks: DecompSubtask[]
  assignment?: AssigneeSuggestion
}
interface DecompModule {
  name: string
  description: string
  task_type: string
  features: DecompFeature[]
}
interface DecompositionTree {
  modules: DecompModule[]
  decomposition_confidence: number
  decomposition_notes: string
}
interface FrdDraft {
  id: string
  pm_developer_id: string
  source_type: string
  source_url: string | null
  source_content: string
  target_folder_id: string | null
  target_list_id: string | null
  target_module_id: string | null
  status: string
  committed_at: string | null
  nerve_summary: string | null
  nerve_keywords: string[] | null
  metadata: Record<string, unknown> | null
  created_at: string
}
interface Decomposition {
  id: string
  version: number
  confidence: number
  llm_model: string
  decomposition_notes: string | null
  tree: DecompositionTree | null
}

const statusColors: Record<string, "green" | "blue" | "orange" | "red" | "grey"> = {
  drafting: "grey",
  ready_for_review: "blue",
  committing: "orange",
  committed: "green",
  abandoned: "grey",
  failed: "red",
}
const priorityColors: Record<string, "red" | "orange" | "blue" | "grey"> = {
  urgent: "red",
  high: "orange",
  normal: "blue",
  low: "grey",
}
const sourceLabels: Record<string, string> = {
  google_doc: "Google Doc",
  confluence: "Confluence",
  clickup_doc: "ClickUp Doc",
  pdf: "PDF",
  paste: "Paste",
}

// ── Collapsible (lightweight accordion) ───────────────────────────────────────

const Collapsible = ({
  defaultOpen = false,
  header,
  headerClassName,
  children,
}: {
  defaultOpen?: boolean
  header: ReactNode
  headerClassName?: string
  children: ReactNode
}) => {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`hover:bg-ui-bg-subtle-hover flex w-full items-center gap-2 text-left transition-colors ${
          headerClassName ?? ""
        }`}
      >
        <TriangleRightMini
          className={`text-ui-fg-muted shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
        />
        <div className="min-w-0 flex-1">{header}</div>
      </button>
      {open && children}
    </div>
  )
}

// ── Labeled field primitives ──────────────────────────────────────────────────

// A titled block — the "proper labeling" for each custom field.
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="mt-3 first:mt-0">
    <Text
      size="xsmall"
      className="text-ui-fg-muted mb-1 font-medium uppercase tracking-wide"
    >
      {label}
    </Text>
    {children}
  </div>
)

// Inline "Label: value" pair for the compact meta row.
const MetaPair = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center gap-1.5">
    <Text size="xsmall" className="text-ui-fg-muted">
      {label}
    </Text>
    {children}
  </div>
)

// ── Assignment card ───────────────────────────────────────────────────────────

const Assignment = ({
  a,
  devNames,
}: {
  a?: AssigneeSuggestion
  devNames: Record<string, string>
}) => {
  if (!a) return null
  const name = a.suggested_assignee_id
    ? devNames[a.suggested_assignee_id] || a.suggested_assignee_id
    : "Unassigned (low confidence)"
  return (
    <div className="bg-ui-bg-subtle rounded-md p-2">
      <div className="flex flex-wrap items-center gap-2">
        <Text size="small" className="font-medium">
          {name}
        </Text>
        <Badge size="2xsmall" color={a.confidence >= 0.6 ? "green" : "orange"}>
          {Math.round((a.confidence || 0) * 100)}% conf
        </Badge>
        {a.is_stretch && (
          <Badge size="2xsmall" color="purple">
            stretch
          </Badge>
        )}
      </div>
      {a.rationale && (
        <Text size="small" className="text-ui-fg-subtle mt-1">
          {a.rationale}
        </Text>
      )}
      {a.alternative_assignees?.length > 0 && (
        <Text size="small" className="text-ui-fg-muted mt-1">
          Alternatives:{" "}
          {a.alternative_assignees.map((alt) => devNames[alt.id] || alt.id).join(", ")}
        </Text>
      )}
    </div>
  )
}

// Compact labeled meta row for a feature / subtask.
const TaskMetaRow = ({
  taskType,
  priority,
  storyPoints,
}: {
  taskType: string
  priority: string
  storyPoints: number
}) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
    <MetaPair label="Type">
      <Badge size="2xsmall" color="blue">
        {taskType}
      </Badge>
    </MetaPair>
    <MetaPair label="Priority">
      <Badge size="2xsmall" color={priorityColors[priority] || "grey"}>
        {priority}
      </Badge>
    </MetaPair>
    <MetaPair label="Story points">
      <Text size="small" className="font-medium">
        {storyPoints}
      </Text>
    </MetaPair>
  </div>
)

const UNASSIGNED = "__unassigned__"

// Shared detail body for a feature or subtask — all custom fields, labeled.
const TaskDetails = ({
  description,
  components,
  criteria,
  tbd,
  assignment,
  devNames,
  assigneeOptions,
  onAssign,
  assignDisabled,
}: {
  description?: string
  components?: string[]
  criteria?: string[]
  tbd?: string[]
  assignment?: AssigneeSuggestion
  devNames: Record<string, string>
  // When provided, the assignee becomes an editable PM control for this leaf.
  assigneeOptions?: Array<{ id: string; full_name: string }>
  onAssign?: (assigneeId: string | null) => void
  assignDisabled?: boolean
}) => {
  const pmId = assignment?.pm_assignee_id ?? null
  const current = pmId ?? assignment?.suggested_assignee_id ?? ""
  // Always include the current assignee, even if out-of-team / inactive, so the
  // Select renders their name instead of going blank.
  const options = [...(assigneeOptions ?? [])]
  if (current && !options.some((o) => o.id === current)) {
    options.push({ id: current, full_name: devNames[current] || current })
  }
  return (
  <>
    {description && (
      <Field label="Description">
        <Text size="small" className="text-ui-fg-subtle whitespace-pre-wrap">
          {description}
        </Text>
      </Field>
    )}
    {components?.length ? (
      <Field label="Components affected">
        <div className="flex flex-wrap gap-1">
          {components.map((c) => (
            <Badge size="2xsmall" color="grey" key={c}>
              {c}
            </Badge>
          ))}
        </div>
      </Field>
    ) : null}
    {criteria?.length ? (
      <Field label="Acceptance criteria">
        <ul className="list-disc space-y-0.5 pl-5">
          {criteria.map((c, i) => (
            <li key={i}>
              <Text size="small" className="text-ui-fg-subtle">
                {c}
              </Text>
            </li>
          ))}
        </ul>
      </Field>
    ) : null}
    {tbd?.length ? (
      <Field label="Needs input (TBD)">
        <div className="flex flex-wrap gap-1">
          {tbd.map((f) => (
            <Badge size="2xsmall" color="orange" key={f}>
              {f}
            </Badge>
          ))}
        </div>
      </Field>
    ) : null}
    {onAssign ? (
      <Field label="Assignee">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[220px]">
            <Select
              value={current || UNASSIGNED}
              disabled={assignDisabled}
              onValueChange={(v) => onAssign(v === UNASSIGNED ? null : v)}
            >
              <Select.Trigger>
                <Select.Value placeholder="Unassigned" />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value={UNASSIGNED}>Unassigned</Select.Item>
                {options.map((d) => (
                  <Select.Item key={d.id} value={d.id}>
                    {d.full_name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          {pmId ? (
            <Badge size="2xsmall" color="purple">
              PM-assigned
            </Badge>
          ) : assignment?.suggested_assignee_id ? (
            <Badge size="2xsmall" color="blue">
              AI-suggested
            </Badge>
          ) : (
            <Badge size="2xsmall" color="grey">
              Unassigned
            </Badge>
          )}
        </div>
        {assignment &&
          (assignment.rationale || assignment.suggested_assignee_id) && (
            <div className="mt-2">
              <Text size="xsmall" className="text-ui-fg-muted mb-1">
                AI recommendation
              </Text>
              <Assignment a={assignment} devNames={devNames} />
            </div>
          )}
      </Field>
    ) : (
      assignment && (
        <Field label="Suggested assignee">
          <Assignment a={assignment} devNames={devNames} />
        </Field>
      )
    )}
  </>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

const FrdDetailPage = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const [draft, setDraft] = useState<FrdDraft | null>(null)
  const [decomp, setDecomp] = useState<Decomposition | null>(null)
  const [versionsCount, setVersionsCount] = useState(0)
  const [devNames, setDevNames] = useState<Record<string, string>>({})
  const [targetNames, setTargetNames] = useState<{
    list: { id: string; name: string } | null
    folder: { id: string; name: string } | null
    module: { id: string; name: string } | null
  }>({ list: null, folder: null, module: null })
  const [memberNames, setMemberNames] = useState<Record<string, string>>({})
  const [activeDevs, setActiveDevs] = useState<
    Array<{ id: string; full_name: string }>
  >([])
  const [team, setTeam] = useState<string[]>([])
  const [savingTeam, setSavingTeam] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<null | "decompose" | "reassign">(null)
  const [highComplexity, setHighComplexity] = useState(false)

  // Manual tree editing (edit/add/delete modules, features, subtasks).
  const [editTarget, setEditTarget] = useState<{
    mi: number
    fi?: number
    si?: number
  } | null>(null)
  const [editForm, setEditForm] = useState<{
    name: string
    description: string
    priority: string
    story_points: string
    components: string
    acceptance: string
  }>({
    name: "",
    description: "",
    priority: "normal",
    story_points: "1",
    components: "",
    acceptance: "",
  })

  const fetchAll = async () => {
    setLoading(true)
    setError(null)
    try {
      const [draftRes, decompRes, devRes] = await Promise.all([
        fetch(`/admin/mimir/frd/${id}`),
        fetch(`/admin/mimir/frd/${id}/decomposition`),
        fetch("/admin/mimir/developers?limit=100"),
      ])
      const draftData = await draftRes.json()
      if (!draftRes.ok) {
        setError(draftData.message || draftData.error || `Error ${draftRes.status}`)
        return
      }
      setDraft(draftData.frd_draft)
      const tm = (draftData.frd_draft?.metadata ?? {}).team_developer_ids
      setTeam(Array.isArray(tm) ? tm.map(String) : [])

      // Resolve ClickUp target names (list / folder / parent-task "module") so
      // the meta shows names, not opaque ids. Best-effort — ClickUp may be
      // unconfigured (503) or an id may be stale; fall back to ids silently.
      const d = draftData.frd_draft as FrdDraft
      const params = new URLSearchParams()
      if (d.target_list_id) params.set("list_id", d.target_list_id)
      if (d.target_folder_id) params.set("folder_id", d.target_folder_id)
      if (d.target_module_id) params.set("module_id", d.target_module_id)
      if ([...params].length > 0) {
        fetch(`/admin/mimir/clickup/resolve?${params}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((names) => names && setTargetNames(names))
          .catch(() => {})
      }

      if (decompRes.ok) {
        const d = await decompRes.json()
        setDecomp(d.decomposition)
        setVersionsCount((d.versions || []).length)
      }
      if (devRes.ok) {
        const dev = await devRes.json()
        const map: Record<string, string> = {}
        for (const d of dev.developers || []) map[d.id] = d.full_name
        setDevNames(map)
        setActiveDevs(
          (dev.developers || [])
            .filter((d: { status?: string }) => d.status === "active")
            .map((d: { id: string; full_name: string }) => ({
              id: d.id,
              full_name: d.full_name,
            }))
        )
      }

      // ClickUp members — to show Reviewers/QA (stored as user ids) by name.
      fetch("/admin/mimir/clickup/members")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return
          const map: Record<string, string> = {}
          for (const m of data.members || []) {
            map[String(m.id)] = m.username || m.email || String(m.id)
          }
          setMemberNames(map)
        })
        .catch(() => {})
    } catch (err) {
      console.error("Failed to load FRD:", err)
      setError("Failed to load FRD. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const runAction = async (
    url: string,
    method: "POST" | "DELETE",
    body?: Record<string, unknown>
  ): Promise<Record<string, unknown> | null> => {
    setBusy(true)
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || `Error ${res.status}`)
      return data
    } catch (err) {
      toast.error((err as Error).message)
      return null
    } finally {
      setBusy(false)
    }
  }

  const handleDecompose = async () => {
    if (
      decomp?.tree &&
      !window.confirm(
        "Re-decomposing regenerates the entire task tree and discards manual edits and assignments. Continue?"
      )
    ) {
      return
    }
    setPending("decompose")
    try {
      const data = await runAction(`/admin/mimir/frd/${id}/decompose`, "POST", {
        high_complexity: highComplexity,
      })
      if (data) {
        toast.success("Decomposition regenerated")
        await fetchAll()
      }
    } finally {
      setPending(null)
    }
  }

  const handleCommit = async () => {
    if (!window.confirm("Commit this decomposition to ClickUp? Tasks will be created.")) return
    const data = await runAction(`/admin/mimir/frd/${id}/commit`, "POST")
    if (data) {
      const ids = (data.commit as { clickup_task_ids?: string[] })?.clickup_task_ids || []
      toast.success(`Committed — ${ids.length} ClickUp tasks created`)
      fetchAll()
    }
  }

  const handleAbandon = async () => {
    if (!window.confirm("Abandon this FRD draft? This cannot be undone.")) return
    const data = await runAction(`/admin/mimir/frd/${id}`, "DELETE")
    if (data) {
      toast.success("FRD abandoned")
      navigate("/mimir/frd")
    }
  }

  const toggleTeam = (devId: string) =>
    setTeam((prev) =>
      prev.includes(devId) ? prev.filter((x) => x !== devId) : [...prev, devId]
    )

  const handleSaveTeam = async () => {
    setSavingTeam(true)
    try {
      const res = await fetch(`/admin/mimir/frd/${id}/team`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ developer_ids: team }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || "Failed to save team")
      toast.success("Team saved")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSavingTeam(false)
    }
  }

  const handleReassign = async (reset: boolean) => {
    setPending("reassign")
    try {
      const data = await runAction(`/admin/mimir/frd/${id}/reassign`, "POST", {
        reset,
      })
      if (data) {
        toast.success(
          reset ? "Assignees reset to AI suggestions" : "Assignees re-suggested"
        )
        const tree = (data.decomposition as { tree?: DecompositionTree })?.tree
        if (tree) setDecomp((prev) => (prev ? { ...prev, tree } : prev))
        else fetchAll()
      }
    } finally {
      setPending(null)
    }
  }

  // Assignments are keyed by tree PATH (module/feature/subtask index), not task
  // name — two manually-added tasks can share a name, so a name key is ambiguous.
  const handleAssign = async (
    mi: number,
    fi: number,
    si: number | undefined,
    assigneeId: string | null
  ) => {
    // Optimistic local update so the accordion doesn't collapse on each change.
    setDecomp((prev) => {
      if (!prev?.tree) return prev
      const tree = structuredClone(prev.tree) as DecompositionTree
      const leaf: DecompFeature | DecompSubtask | undefined =
        si != null ? tree.modules[mi]?.features[fi]?.subtasks[si] : tree.modules[mi]?.features[fi]
      if (leaf) {
        if (!leaf.assignment) {
          leaf.assignment = {
            suggested_assignee_id: null,
            confidence: 0,
            rationale: "",
            is_stretch: false,
            alternative_assignees: [],
          }
        }
        leaf.assignment.pm_assignee_id = assigneeId
      }
      return { ...prev, tree }
    })
    try {
      const res = await fetch(`/admin/mimir/frd/${id}/assignments`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignments: [
            {
              module_index: mi,
              feature_index: fi,
              subtask_index: si ?? null,
              assignee_id: assigneeId,
            },
          ],
        }),
      })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.message || d.error || "Failed to save assignee")
      }
    } catch (err) {
      toast.error((err as Error).message)
      fetchAll() // revert to server state on failure
    }
  }

  // ── Manual tree editing ──────────────────────────────────────────────────────

  const newModule = (): DecompModule => ({
    name: "New module",
    description: "",
    task_type: "backend",
    features: [],
  })
  const newFeature = (): DecompFeature => ({
    name: "New feature",
    task_type: "backend",
    description: "",
    priority: "normal",
    story_points: 1,
    components_affected: [],
    acceptance_criteria: [],
    subtasks: [],
  })
  const newSubtask = (): DecompSubtask => ({
    name: "New subtask",
    task_type: "backend",
    description: "",
    priority: "normal",
    story_points: 1,
    components_affected: [],
    acceptance_criteria: [],
    tbd_fields: [],
  })

  const splitCsv = (v: string) =>
    v.split(",").map((s) => s.trim()).filter(Boolean)
  const splitLines = (v: string) =>
    v.split("\n").map((s) => s.trim()).filter(Boolean)

  // Persist the whole edited tree (optimistic) via the decomposition-edit route.
  const persistTree = async (tree: DecompositionTree) => {
    setDecomp((prev) => (prev ? { ...prev, tree } : prev))
    try {
      const res = await fetch(`/admin/mimir/frd/${id}/decomposition/edit`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tree }),
      })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.message || d.error || "Failed to save changes")
      }
    } catch (err) {
      toast.error((err as Error).message)
      fetchAll()
    }
  }

  // Clone the current tree, apply a mutation, persist.
  const mutateTree = (fn: (tree: DecompositionTree) => void) => {
    if (!decomp?.tree) return
    const tree = structuredClone(decomp.tree) as DecompositionTree
    fn(tree)
    persistTree(tree)
  }

  const editLevel = editTarget
    ? editTarget.si != null
      ? "subtask"
      : editTarget.fi != null
      ? "feature"
      : "module"
    : null

  const openEdit = (mi: number, fi?: number, si?: number) => {
    const tree = decomp?.tree
    if (!tree) return
    const mod = tree.modules[mi]
    if (si != null && fi != null) {
      const sub = mod.features[fi].subtasks[si]
      setEditForm({
        name: sub.name,
        description: sub.description,
        priority: sub.priority,
        story_points: String(sub.story_points),
        components: sub.components_affected.join(", "),
        acceptance: sub.acceptance_criteria.join("\n"),
      })
    } else if (fi != null) {
      const feat = mod.features[fi]
      setEditForm({
        name: feat.name,
        description: feat.description,
        priority: feat.priority,
        story_points: String(feat.story_points),
        components: feat.components_affected.join(", "),
        acceptance: feat.acceptance_criteria.join("\n"),
      })
    } else {
      setEditForm({
        name: mod.name,
        description: mod.description,
        priority: "normal",
        story_points: "1",
        components: "",
        acceptance: "",
      })
    }
    setEditTarget({ mi, fi, si })
  }

  const saveEdit = () => {
    if (!editTarget) return
    const { mi, fi, si } = editTarget
    mutateTree((tree) => {
      const mod = tree.modules[mi]
      if (si != null && fi != null) {
        const sub = mod.features[fi].subtasks[si]
        sub.name = editForm.name.trim() || sub.name
        sub.description = editForm.description
        sub.priority = editForm.priority
        sub.story_points = Number(editForm.story_points) || 0
        sub.components_affected = splitCsv(editForm.components)
        sub.acceptance_criteria = splitLines(editForm.acceptance)
      } else if (fi != null) {
        const feat = mod.features[fi]
        feat.name = editForm.name.trim() || feat.name
        feat.description = editForm.description
        feat.priority = editForm.priority
        feat.story_points = Number(editForm.story_points) || 0
        feat.components_affected = splitCsv(editForm.components)
        feat.acceptance_criteria = splitLines(editForm.acceptance)
      } else {
        mod.name = editForm.name.trim() || mod.name
        mod.description = editForm.description
      }
    })
    setEditTarget(null)
  }

  const addModule = () => mutateTree((t) => t.modules.push(newModule()))
  const addFeature = (mi: number) =>
    mutateTree((t) => t.modules[mi].features.push(newFeature()))
  const addSubtask = (mi: number, fi: number) =>
    mutateTree((t) => t.modules[mi].features[fi].subtasks.push(newSubtask()))

  const deleteModule = (mi: number, name: string) => {
    if (!window.confirm(`Delete module "${name}" and everything under it?`)) return
    mutateTree((t) => t.modules.splice(mi, 1))
  }
  const deleteFeature = (mi: number, fi: number, name: string) => {
    if (!window.confirm(`Delete feature "${name}"?`)) return
    mutateTree((t) => t.modules[mi].features.splice(fi, 1))
  }
  const deleteSubtask = (mi: number, fi: number, si: number, name: string) => {
    if (!window.confirm(`Delete subtask "${name}"?`)) return
    mutateTree((t) => t.modules[mi].features[fi].subtasks.splice(si, 1))
  }

  const status = draft?.status ?? ""
  const assignDisabled = status === "committed" || status === "committing"
  const assigneeOptions = team.length
    ? activeDevs.filter((d) => team.includes(d.id))
    : activeDevs
  const canDecompose = status === "drafting" || status === "ready_for_review"
  const canCommit = status === "ready_for_review"
  const canAbandon = status !== "committed" && status !== "abandoned"

  const keywords = useMemo(
    () => (Array.isArray(draft?.nerve_keywords) ? draft!.nerve_keywords : []),
    [draft]
  )

  // One-time custom-field values captured at ingestion (draft.metadata) — shown
  // read-only so the PM can confirm them before committing.
  const fieldValues = useMemo(() => {
    const m = (draft?.metadata ?? {}) as Record<string, unknown>
    const str = (v: unknown) =>
      v !== undefined && v !== null && String(v).length ? String(v) : undefined
    const names = (v: unknown) =>
      Array.isArray(v)
        ? v.map((id) => memberNames[String(id)] || String(id))
        : []
    return {
      client: str(m.client),
      project: str(m.project),
      releaseTag: str(m.release_tag),
      mockupUrl: str(m.mockup_url),
      costPerPoint: str(m.cost_per_point),
      billable: typeof m.billable === "boolean" ? m.billable : undefined,
      reviewers: names(m.reviewers),
      qa: names(m.qa),
    }
  }, [draft, memberNames])

  const hasFieldValues =
    !!fieldValues.client ||
    !!fieldValues.project ||
    !!fieldValues.releaseTag ||
    !!fieldValues.mockupUrl ||
    !!fieldValues.costPerPoint ||
    fieldValues.billable !== undefined ||
    fieldValues.reviewers.length > 0 ||
    fieldValues.qa.length > 0

  if (loading) {
    return (
      <Container className="p-6">
        <Text className="text-ui-fg-subtle">Loading…</Text>
      </Container>
    )
  }
  if (error || !draft) {
    return (
      <Container className="flex flex-col items-center justify-center p-10">
        <Text className="text-ui-fg-error mb-2">{error || "Not found"}</Text>
        <Link to="/mimir/frd">
          <Button variant="secondary">Back to FRDs</Button>
        </Link>
      </Container>
    )
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header + actions */}
      <div className="flex items-start justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/mimir/frd">
            <Button variant="transparent">
              <ArrowUturnLeft />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Heading level="h1">
                {draft.nerve_summary?.split("\n")[0].slice(0, 80) || "FRD"}
              </Heading>
              <Badge color={statusColors[status] || "grey"}>
                {status.replace(/_/g, " ")}
              </Badge>
            </div>
            <Text className="text-ui-fg-subtle">
              {sourceLabels[draft.source_type] ?? draft.source_type} ·{" "}
              PM: {devNames[draft.pm_developer_id] || draft.pm_developer_id}
            </Text>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <IconButton variant="transparent" onClick={fetchAll} disabled={busy}>
            <ArrowPath />
          </IconButton>
          {canAbandon && (
            <Button variant="danger" onClick={handleAbandon} disabled={busy}>
              <Trash />
              Abandon
            </Button>
          )}
        </div>
      </div>

      {/* Meta */}
      <div className="grid grid-cols-2 gap-x-8 gap-y-2 px-6 py-4 md:grid-cols-4">
        <Meta
          label="Target List"
          value={targetNames.list?.name || draft.target_list_id || "—"}
          sub={targetNames.list ? draft.target_list_id || undefined : undefined}
        />
        <Meta
          label="Target Folder"
          value={targetNames.folder?.name || draft.target_folder_id || "—"}
          sub={targetNames.folder ? draft.target_folder_id || undefined : undefined}
        />
        <Meta
          label="Target Module"
          value={targetNames.module?.name || draft.target_module_id || "—"}
          sub={targetNames.module ? draft.target_module_id || undefined : undefined}
        />
        <Meta
          label="Created"
          value={new Date(draft.created_at).toLocaleString()}
        />
        <Meta
          label="Committed"
          value={draft.committed_at ? new Date(draft.committed_at).toLocaleString() : "—"}
        />
        {draft.source_url && (
          <div className="col-span-2">
            <Text size="small" className="text-ui-fg-muted">
              Source URL
            </Text>
            <a
              href={draft.source_url}
              target="_blank"
              rel="noreferrer"
              className="text-ui-fg-interactive hover:underline text-sm break-all"
            >
              {draft.source_url}
            </a>
          </div>
        )}
      </div>

      {/* Summary + keywords */}
      {(draft.nerve_summary || keywords.length > 0) && (
        <div className="px-6 py-4">
          <Heading level="h2" className="mb-2">
            Summary
          </Heading>
          {draft.nerve_summary && (
            <Text className="text-ui-fg-subtle whitespace-pre-wrap">
              {draft.nerve_summary}
            </Text>
          )}
          {keywords.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {keywords.map((k) => (
                <Badge size="2xsmall" key={k} color="grey">
                  {k}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}

      {/* One-time task field values (from ingestion) */}
      {hasFieldValues && (
        <div className="px-6 py-4">
          <Heading level="h2" className="mb-1">
            Task Field Values
          </Heading>
          <Text size="small" className="text-ui-fg-subtle mb-3">
            Written to every committed task’s ClickUp custom fields.
          </Text>
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 md:grid-cols-4">
            {fieldValues.client && <Meta label="Client" value={fieldValues.client} />}
            {fieldValues.project && <Meta label="Project" value={fieldValues.project} />}
            {fieldValues.releaseTag && (
              <Meta label="Release Tag" value={fieldValues.releaseTag} />
            )}
            {fieldValues.costPerPoint && (
              <Meta label="Cost / point" value={fieldValues.costPerPoint} />
            )}
            {fieldValues.billable !== undefined && (
              <div>
                <Text size="small" className="text-ui-fg-muted">
                  Billable
                </Text>
                <Badge size="2xsmall" color={fieldValues.billable ? "green" : "grey"}>
                  {fieldValues.billable ? "Yes" : "No"}
                </Badge>
              </div>
            )}
            {fieldValues.reviewers.length > 0 && (
              <div>
                <Text size="small" className="text-ui-fg-muted">
                  Reviewers
                </Text>
                <Text size="small" className="font-medium">
                  {fieldValues.reviewers.join(", ")}
                </Text>
              </div>
            )}
            {fieldValues.qa.length > 0 && (
              <div>
                <Text size="small" className="text-ui-fg-muted">
                  QA
                </Text>
                <Text size="small" className="font-medium">
                  {fieldValues.qa.join(", ")}
                </Text>
              </div>
            )}
            {fieldValues.mockupUrl && (
              <div className="col-span-2">
                <Text size="small" className="text-ui-fg-muted">
                  Mockup / Design Doc
                </Text>
                <a
                  href={fieldValues.mockupUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-ui-fg-interactive hover:underline break-all text-sm"
                >
                  {fieldValues.mockupUrl}
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Project team + assignment controls */}
      <div className="px-6 py-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="text-ui-fg-subtle" />
            <Heading level="h2">Project Team</Heading>
            <Badge size="2xsmall" color="grey">
              {team.length > 0 ? `${team.length} selected` : "all active"}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="small"
              onClick={handleSaveTeam}
              disabled={savingTeam || assignDisabled}
            >
              {savingTeam ? "Saving..." : "Save team"}
            </Button>
            <DropdownMenu>
              <DropdownMenu.Trigger asChild>
                <Button variant="primary" size="small" disabled={busy || !decomp}>
                  <PlaySolid />
                  Re-suggest assignees
                  <ChevronDownMini />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content>
                <DropdownMenu.Item onClick={() => handleReassign(false)}>
                  Keep my manual picks
                </DropdownMenu.Item>
                <DropdownMenu.Item onClick={() => handleReassign(true)}>
                  Reset all to AI suggestions
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          </div>
        </div>
        <Text size="small" className="text-ui-fg-subtle mb-2">
          Who works on this FRD. Only these developers are considered when
          suggesting assignees — leave empty to consider all active developers.
        </Text>
        {activeDevs.length === 0 ? (
          <Text size="small" className="text-ui-fg-muted">
            No active developers found.
          </Text>
        ) : (
          <div className="grid max-h-56 grid-cols-2 gap-1 overflow-auto rounded-md border p-2 md:grid-cols-3">
            {activeDevs.map((d) => (
              <label
                key={d.id}
                className="hover:bg-ui-bg-subtle flex cursor-pointer items-center gap-2 rounded px-1 py-1"
              >
                <Checkbox
                  checked={team.includes(d.id)}
                  onCheckedChange={() => toggleTeam(d.id)}
                  disabled={assignDisabled}
                />
                <Text size="small">{d.full_name}</Text>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Decomposition review */}
      <div className="px-6 py-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Heading level="h2">Decomposition</Heading>
            {decomp && (
              <>
                <Badge color="blue">v{decomp.version}</Badge>
                <Badge color={decomp.confidence >= 0.6 ? "green" : "orange"}>
                  {Math.round((decomp.confidence || 0) * 100)}% confidence
                </Badge>
                {versionsCount > 1 && (
                  <Text size="small" className="text-ui-fg-muted">
                    ({versionsCount} versions)
                  </Text>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Switch
                id="hc"
                checked={highComplexity}
                onCheckedChange={setHighComplexity}
                disabled={!canDecompose || busy}
              />
              <Label htmlFor="hc" className="text-ui-fg-subtle">
                High complexity
              </Label>
            </div>
            <Button
              variant="secondary"
              onClick={handleDecompose}
              disabled={!canDecompose || busy}
              isLoading={pending === "decompose"}
            >
              <PlaySolid />
              {decomp ? "Re-decompose" : "Decompose"}
            </Button>
            <Button
              variant="primary"
              onClick={handleCommit}
              disabled={!canCommit || busy || !decomp}
            >
              <CheckCircle />
              Commit to ClickUp
            </Button>
          </div>
        </div>

        {decomp?.decomposition_notes && (
          <div className="mb-3 rounded-md bg-ui-bg-subtle p-3">
            <Text size="small" className="text-ui-fg-subtle">
              {decomp.decomposition_notes}
            </Text>
          </div>
        )}

        {pending === "decompose" ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border p-10">
            <ArrowPath className="text-ui-fg-interactive animate-spin" />
            <Text className="text-ui-fg-subtle">
              Decomposing FRD — this can take up to a minute…
            </Text>
          </div>
        ) : !decomp || !decomp.tree ? (
          <div className="rounded-lg border border-dashed p-8 text-center">
            <Text className="text-ui-fg-subtle">
              No decomposition yet. Click “Decompose” to generate a task tree.
            </Text>
          </div>
        ) : (
          <div className="space-y-3">
            {pending === "reassign" && (
              <div className="bg-ui-bg-subtle flex items-center gap-2 rounded-md px-3 py-2">
                <ArrowPath className="text-ui-fg-interactive animate-spin" />
                <Text size="small" className="text-ui-fg-subtle">
                  Re-suggesting assignees…
                </Text>
              </div>
            )}
            {decomp.tree.modules.map((mod, mi) => {
              const modulePoints = mod.features.reduce(
                (sum, f) => sum + (f.story_points || 0),
                0
              )
              return (
                <div key={mi} className="rounded-lg border">
                  <Collapsible
                    defaultOpen
                    headerClassName="bg-ui-bg-subtle rounded-t-lg px-4 py-3"
                    header={
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CubeSolid className="text-ui-tag-purple-icon shrink-0" />
                          <Badge size="2xsmall" color="purple">
                            Module
                          </Badge>
                          <Text className="text-ui-fg-base font-bold">{mod.name}</Text>
                        </div>
                        <Text size="xsmall" className="text-ui-fg-muted">
                          {mod.features.length}{" "}
                          {mod.features.length === 1 ? "feature" : "features"} ·{" "}
                          {modulePoints} pts
                        </Text>
                      </div>
                    }
                  >
                    <div className="space-y-2 p-3">
                      {!assignDisabled && (
                        <div className="flex items-center gap-1 pb-1">
                          <IconButton
                            size="small"
                            variant="transparent"
                            onClick={() => openEdit(mi)}
                          >
                            <Pencil />
                          </IconButton>
                          <IconButton
                            size="small"
                            variant="transparent"
                            onClick={() => deleteModule(mi, mod.name)}
                          >
                            <Trash className="text-ui-fg-error" />
                          </IconButton>
                          <Button
                            size="small"
                            variant="transparent"
                            onClick={() => addFeature(mi)}
                          >
                            <PlusMini />
                            Add feature
                          </Button>
                        </div>
                      )}
                      {mod.description && (
                        <Text size="small" className="text-ui-fg-subtle px-1 pb-1">
                          {mod.description}
                        </Text>
                      )}
                      {mod.features.map((feat, fi) => (
                        <div key={fi} className="rounded-md border">
                          <Collapsible
                            headerClassName="px-3 py-2 rounded-md"
                            header={
                              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                <div className="flex min-w-0 items-center gap-2">
                                  <Bolt className="text-ui-tag-blue-icon shrink-0" />
                                  <Badge size="2xsmall" color="blue">
                                    Feature
                                  </Badge>
                                  <Text className="text-ui-fg-base truncate font-semibold">
                                    {feat.name}
                                  </Text>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <Badge
                                    size="2xsmall"
                                    color={priorityColors[feat.priority] || "grey"}
                                  >
                                    {feat.priority}
                                  </Badge>
                                  <Badge size="2xsmall">{feat.story_points} pts</Badge>
                                  {feat.subtasks.length > 0 && (
                                    <Text size="xsmall" className="text-ui-fg-muted">
                                      {feat.subtasks.length} subtasks
                                    </Text>
                                  )}
                                </div>
                              </div>
                            }
                          >
                            <div className="border-t px-3 py-3">
                              {!assignDisabled && (
                                <div className="mb-2 flex items-center gap-1">
                                  <IconButton
                                    size="small"
                                    variant="transparent"
                                    onClick={() => openEdit(mi, fi)}
                                  >
                                    <Pencil />
                                  </IconButton>
                                  <IconButton
                                    size="small"
                                    variant="transparent"
                                    onClick={() => deleteFeature(mi, fi, feat.name)}
                                  >
                                    <Trash className="text-ui-fg-error" />
                                  </IconButton>
                                  <Button
                                    size="small"
                                    variant="transparent"
                                    onClick={() => addSubtask(mi, fi)}
                                  >
                                    <PlusMini />
                                    Add subtask
                                  </Button>
                                </div>
                              )}
                              <TaskMetaRow
                                taskType={feat.task_type}
                                priority={feat.priority}
                                storyPoints={feat.story_points}
                              />
                              <TaskDetails
                                description={feat.description}
                                components={feat.components_affected}
                                criteria={feat.acceptance_criteria}
                                assignment={
                                  feat.subtasks.length === 0 ? feat.assignment : undefined
                                }
                                devNames={devNames}
                                assigneeOptions={assigneeOptions}
                                onAssign={
                                  feat.subtasks.length === 0
                                    ? (assigneeId) => handleAssign(mi, fi, undefined, assigneeId)
                                    : undefined
                                }
                                assignDisabled={assignDisabled}
                              />

                              {feat.subtasks.length > 0 && (
                                <Field label={`Subtasks (${feat.subtasks.length})`}>
                                  <div className="space-y-2">
                                    {feat.subtasks.map((sub, si) => (
                                      <div
                                        key={si}
                                        className="bg-ui-bg-subtle rounded-md border"
                                      >
                                        <Collapsible
                                          headerClassName="px-3 py-2 rounded-md"
                                          header={
                                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                              <div className="flex min-w-0 items-center gap-2">
                                                <CheckCircleSolid className="text-ui-fg-muted shrink-0" />
                                                <Badge size="2xsmall">Subtask</Badge>
                                                <Text
                                                  size="small"
                                                  className="text-ui-fg-base truncate font-semibold"
                                                >
                                                  {sub.name}
                                                </Text>
                                              </div>
                                              <div className="flex shrink-0 items-center gap-1.5">
                                                <Badge
                                                  size="2xsmall"
                                                  color={
                                                    priorityColors[sub.priority] || "grey"
                                                  }
                                                >
                                                  {sub.priority}
                                                </Badge>
                                                <Badge size="2xsmall">
                                                  {sub.story_points} pts
                                                </Badge>
                                              </div>
                                            </div>
                                          }
                                        >
                                          <div className="border-t px-3 py-3">
                                            {!assignDisabled && (
                                              <div className="mb-2 flex items-center gap-1">
                                                <IconButton
                                                  size="small"
                                                  variant="transparent"
                                                  onClick={() => openEdit(mi, fi, si)}
                                                >
                                                  <Pencil />
                                                </IconButton>
                                                <IconButton
                                                  size="small"
                                                  variant="transparent"
                                                  onClick={() =>
                                                    deleteSubtask(mi, fi, si, sub.name)
                                                  }
                                                >
                                                  <Trash className="text-ui-fg-error" />
                                                </IconButton>
                                              </div>
                                            )}
                                            <TaskMetaRow
                                              taskType={sub.task_type}
                                              priority={sub.priority}
                                              storyPoints={sub.story_points}
                                            />
                                            <TaskDetails
                                              description={sub.description}
                                              components={sub.components_affected}
                                              criteria={sub.acceptance_criteria}
                                              tbd={sub.tbd_fields}
                                              assignment={sub.assignment}
                                              devNames={devNames}
                                              assigneeOptions={assigneeOptions}
                                              onAssign={(assigneeId) =>
                                                handleAssign(mi, fi, si, assigneeId)
                                              }
                                              assignDisabled={assignDisabled}
                                            />
                                          </div>
                                        </Collapsible>
                                      </div>
                                    ))}
                                  </div>
                                </Field>
                              )}
                            </div>
                          </Collapsible>
                        </div>
                      ))}
                    </div>
                  </Collapsible>
                </div>
              )
            })}
            {!assignDisabled && (
              <Button variant="secondary" size="small" onClick={addModule}>
                <PlusMini />
                Add module
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Source content */}
      <div className="px-6 py-4">
        <Heading level="h2" className="mb-2">
          Source Content
        </Heading>
        <div className="max-h-96 overflow-auto rounded-md bg-ui-bg-subtle p-3">
          <Text size="small" className="text-ui-fg-subtle whitespace-pre-wrap">
            {draft.source_content}
          </Text>
        </div>
      </div>

      {/* Edit drawer for module / feature / subtask */}
      <Drawer open={!!editTarget} onOpenChange={(o) => !o && setEditTarget(null)}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>
              Edit {editLevel === "subtask" ? "Subtask" : editLevel === "feature" ? "Feature" : "Module"}
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-4 overflow-auto">
            <div>
              <Label>Name</Label>
              <Input
                value={editForm.name}
                onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                rows={4}
                value={editForm.description}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, description: e.target.value }))
                }
              />
            </div>
            {editLevel !== "module" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Priority</Label>
                    <Select
                      value={editForm.priority}
                      onValueChange={(v) =>
                        setEditForm((p) => ({ ...p, priority: v }))
                      }
                    >
                      <Select.Trigger>
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Content>
                        <Select.Item value="urgent">Urgent</Select.Item>
                        <Select.Item value="high">High</Select.Item>
                        <Select.Item value="normal">Normal</Select.Item>
                        <Select.Item value="low">Low</Select.Item>
                      </Select.Content>
                    </Select>
                  </div>
                  <div>
                    <Label>Story points</Label>
                    <Input
                      type="number"
                      min="0"
                      value={editForm.story_points}
                      onChange={(e) =>
                        setEditForm((p) => ({ ...p, story_points: e.target.value }))
                      }
                    />
                  </div>
                </div>
                <div>
                  <Label>Components affected</Label>
                  <Input
                    value={editForm.components}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, components: e.target.value }))
                    }
                    placeholder="comma-separated, e.g. api, auth"
                  />
                </div>
                <div>
                  <Label>Acceptance criteria</Label>
                  <Textarea
                    rows={5}
                    value={editForm.acceptance}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, acceptance: e.target.value }))
                    }
                    placeholder="One per line"
                  />
                </div>
              </>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            <Button variant="secondary" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button onClick={saveEdit}>Save</Button>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

const Meta = ({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub?: string
}) => (
  <div>
    <Text size="small" className="text-ui-fg-muted">
      {label}
    </Text>
    <Text size="small" className="font-medium">
      {value}
    </Text>
    {sub && (
      <Text size="xsmall" className="text-ui-fg-muted break-all">
        {sub}
      </Text>
    )}
  </div>
)

export default FrdDetailPage
