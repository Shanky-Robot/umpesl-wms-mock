import {
  Container,
  Heading,
  Button,
  Text,
  Input,
  Label,
  Select,
  Switch,
  Checkbox,
  Textarea,
  toast,
  Toaster,
} from "@medusajs/ui"
import { ArrowUturnLeft, PlusMini } from "@medusajs/icons"
import { useEffect, useState, type KeyboardEvent } from "react"
import { Link, useNavigate } from "react-router-dom"

interface DeveloperOption {
  id: string
  full_name: string
}

interface ClickUpSpace {
  id: string
  name: string
}

interface ClickUpList {
  id: string
  name: string
}

interface ClickUpFolder {
  id: string
  name: string
  lists: ClickUpList[]
}

type SourceType = "google_doc" | "confluence" | "clickup_doc" | "pdf" | "paste"

const URL_SOURCES: SourceType[] = ["google_doc", "confluence", "clickup_doc"]

// Scrollable multi-select of ClickUp members for the Reviewers / QA fields.
const MemberPicker = ({
  members,
  selected,
  onToggle,
}: {
  members: Array<{ id: string; label: string }>
  selected: string[]
  onToggle: (id: string) => void
}) => {
  if (members.length === 0) {
    return (
      <Text className="text-ui-fg-muted text-xs">
        No ClickUp members available.
      </Text>
    )
  }
  return (
    <div className="max-h-40 overflow-auto rounded-md border p-2">
      {members.map((m) => (
        <label
          key={m.id}
          className="hover:bg-ui-bg-subtle flex cursor-pointer items-center gap-2 rounded px-1 py-1"
        >
          <Checkbox
            checked={selected.includes(m.id)}
            onCheckedChange={() => onToggle(m.id)}
          />
          <Text size="small">{m.label}</Text>
        </label>
      ))}
    </div>
  )
}

const CreateFrdPage = () => {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [developers, setDevelopers] = useState<DeveloperOption[]>([])

  // ClickUp picker (Space → Folder → List) from real ClickUp data.
  const [spaces, setSpaces] = useState<ClickUpSpace[]>([])
  const [folders, setFolders] = useState<ClickUpFolder[]>([])
  const [folderlessLists, setFolderlessLists] = useState<ClickUpList[]>([])
  const [lists, setLists] = useState<ClickUpList[]>([])
  const [selectedSpace, setSelectedSpace] = useState("")
  const [selectedFolder, setSelectedFolder] = useState("")
  const [clickupAvailable, setClickupAvailable] = useState(false)
  // Preview of the auto field-mapping for the picked list.
  const [fieldMapping, setFieldMapping] = useState<Record<string, string>>({})
  const [unmatchedFields, setUnmatchedFields] = useState<string[]>([])

  const [sourceType, setSourceType] = useState<SourceType>("paste")
  const [sourceUrl, setSourceUrl] = useState("")
  const [content, setContent] = useState("")
  const [fileBase64, setFileBase64] = useState("")
  const [fileName, setFileName] = useState("")

  const [pmDeveloperId, setPmDeveloperId] = useState("")
  const [targetFolderId, setTargetFolderId] = useState("")
  const [targetListId, setTargetListId] = useState("")
  const [targetModuleId, setTargetModuleId] = useState("")
  const [skipRag, setSkipRag] = useState(false)
  const [phase, setPhase] = useState("")
  const [projectCode, setProjectCode] = useState("")
  const [instructions, setInstructions] = useState("")

  // One-time ClickUp custom-field values, captured here and applied to every
  // task at commit (stored in the draft's metadata).
  const [members, setMembers] = useState<Array<{ id: string; label: string }>>([])
  const [clientOptions, setClientOptions] = useState<string[]>([])
  const [projectOptions, setProjectOptions] = useState<string[]>([])
  const [cfClient, setCfClient] = useState("")
  const [cfProject, setCfProject] = useState("")
  const [releaseTag, setReleaseTag] = useState("")
  const [reviewers, setReviewers] = useState<string[]>([])
  const [qa, setQa] = useState<string[]>([])
  const [billable, setBillable] = useState(false)
  const [mockupUrl, setMockupUrl] = useState("")
  const [costPerPoint, setCostPerPoint] = useState("100")

  const toggleId = (
    list: string[],
    setList: (v: string[]) => void,
    id: string
  ) => setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/admin/mimir/developers?limit=100&status=active")
        const data = await res.json()
        if (res.ok) setDevelopers(data.developers || [])
      } catch {
        // Non-fatal — the field falls back to an empty picker.
      }
    })()
  }, [])

  // Load ClickUp spaces so the target folder can be picked instead of pasted.
  // If ClickUp isn't configured the pickers stay hidden and manual entry works.
  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/admin/mimir/clickup/spaces")
        const data = await res.json()
        if (res.ok) {
          setSpaces(data.spaces || [])
          setClickupAvailable(true)
        }
      } catch {
        // Non-fatal.
      }
    })()
  }, [])

  // Workspace members — for the Reviewers / QA (Users) pickers.
  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/admin/mimir/clickup/members")
        const data = await res.json()
        if (res.ok) {
          setMembers(
            (data.members || []).map(
              (m: { id: number | string; username?: string; email?: string }) => ({
                id: String(m.id),
                label: m.username || m.email || String(m.id),
              })
            )
          )
        }
      } catch {
        // Non-fatal — Reviewers/QA pickers stay empty.
      }
    })()
  }, [])

  // On space change, load its folders (each with lists) + folderless lists.
  const onSelectSpace = async (spaceId: string) => {
    setSelectedSpace(spaceId)
    setFolders([])
    setFolderlessLists([])
    setSelectedFolder("")
    setLists([])
    setTargetFolderId("")
    setTargetListId("")
    setFieldMapping({})
    setUnmatchedFields([])
    try {
      const res = await fetch(
        `/admin/mimir/clickup/lists?space_id=${encodeURIComponent(spaceId)}`
      )
      const data = await res.json()
      if (res.ok) {
        setFolders(data.folders || [])
        setFolderlessLists(data.folderless_lists || [])
      }
    } catch {
      // Non-fatal — the pickers stay empty; manual entry still works.
    }
  }

  // Selecting a folder fills target_folder_id and populates its lists. The
  // sentinel "__none__" means "lists that live directly in the space".
  const onSelectFolder = (folderId: string) => {
    setSelectedFolder(folderId)
    setTargetListId("")
    setFieldMapping({})
    setUnmatchedFields([])
    if (folderId === "__none__") {
      setTargetFolderId("")
      setLists(folderlessLists)
      return
    }
    setTargetFolderId(folderId)
    const folder = folders.find((f) => f.id === folderId)
    setLists(folder?.lists || [])
  }

  // Selecting a list fills target_list_id and previews the auto field-mapping.
  const onSelectList = async (listId: string) => {
    setTargetListId(listId)
    setFieldMapping({})
    setUnmatchedFields([])
    try {
      const res = await fetch(
        `/admin/mimir/clickup/lists/${encodeURIComponent(listId)}/fields`
      )
      const data = await res.json()
      if (res.ok) {
        setFieldMapping(data.mapping || {})
        setUnmatchedFields(data.unmatched || [])
        // Pull the Client / Project dropdown options so they can be picked here.
        const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")
        type CF = {
          name: string
          type_config?: { options?: Array<{ name?: string; label?: string }> }
        }
        const fields: CF[] = data.fields || []
        const optionsFor = (aliases: string[]): string[] => {
          const f = fields.find((x) => aliases.includes(norm(x.name)))
          return (f?.type_config?.options || [])
            .map((o) => o.name ?? o.label ?? "")
            .filter(Boolean)
        }
        setClientOptions(optionsFor(["client", "customer"]))
        setProjectOptions(optionsFor(["project", "projectcode", "projectname"]))
        setCfClient("")
        setCfProject("")
      }
    } catch {
      // Non-fatal — the mapping preview just stays hidden.
    }
  }

  const handleFile = (file: File | undefined) => {
    if (!file) return
    setFileName(file.name)
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || "")
      // Strip the "data:...;base64," prefix — the API expects raw base64.
      setFileBase64(result.includes(",") ? result.split(",")[1] : result)
    }
    reader.readAsDataURL(file)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      e.preventDefault()
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    // Build metadata from the optional PM-context fields.
    const metadata: Record<string, unknown> = {}
    if (phase) metadata.phase = phase
    if (projectCode) metadata.project_code = projectCode
    if (instructions) metadata.instructions = instructions
    // One-time ClickUp custom-field values (applied to every task at commit).
    if (cfClient) metadata.client = cfClient
    if (cfProject) metadata.project = cfProject
    if (releaseTag) metadata.release_tag = releaseTag
    if (reviewers.length) metadata.reviewers = reviewers
    if (qa.length) metadata.qa = qa
    if (billable) metadata.billable = true
    if (mockupUrl) metadata.mockup_url = mockupUrl
    if (costPerPoint && Number(costPerPoint) > 0) {
      metadata.cost_per_point = Number(costPerPoint)
    }

    const body: Record<string, unknown> = {
      source_type: sourceType,
      pm_developer_id: pmDeveloperId,
      target_list_id: targetListId,
      skip_rag: skipRag,
      ...(targetFolderId ? { target_folder_id: targetFolderId } : {}),
      ...(targetModuleId ? { target_module_id: targetModuleId } : {}),
      ...(Object.keys(metadata).length ? { metadata } : {}),
    }

    if (URL_SOURCES.includes(sourceType)) body.source_url = sourceUrl
    if (sourceType === "pdf") {
      body.file_base64 = fileBase64
      body.file_name = fileName
    }
    if (sourceType === "paste") body.content = content

    try {
      const response = await fetch("/admin/mimir/frd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.message || data.error || "Failed to ingest FRD")
      }
      toast.success("FRD ingested — decomposition starting")
      navigate(`/mimir/frd/${data.frd_draft.frd_draft_id}`)
    } catch (err) {
      const message = (err as Error).message
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/mimir/frd">
            <Button variant="transparent">
              <ArrowUturnLeft />
            </Button>
          </Link>
          <div>
            <Heading level="h1">Ingest FRD</Heading>
            <Text className="text-ui-fg-subtle">
              Index a Functional Requirements Document and start decomposition
            </Text>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
        {error && (
          <div className="bg-ui-bg-subtle-hover px-6 py-3">
            <Text className="text-ui-fg-error">{error}</Text>
          </div>
        )}

        {/* Source */}
        <div className="px-6 py-6">
          <Heading level="h2" className="mb-4">
            Source
          </Heading>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="source_type">Source Type *</Label>
              <Select
                value={sourceType}
                onValueChange={(v) => setSourceType(v as SourceType)}
              >
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="google_doc">Google Doc</Select.Item>
                  <Select.Item value="confluence">Confluence</Select.Item>
                  <Select.Item value="clickup_doc">ClickUp Doc</Select.Item>
                  <Select.Item value="pdf">PDF Upload</Select.Item>
                  <Select.Item value="paste">Paste</Select.Item>
                </Select.Content>
              </Select>
            </div>

            {URL_SOURCES.includes(sourceType) && (
              <div>
                <Label htmlFor="source_url">Source URL *</Label>
                <Input
                  id="source_url"
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://..."
                  required
                />
              </div>
            )}

            {sourceType === "pdf" && (
              <div>
                <Label htmlFor="file">PDF File *</Label>
                <Input
                  id="file"
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                  required
                />
                {fileName && (
                  <Text className="text-ui-fg-subtle text-xs mt-1">{fileName}</Text>
                )}
              </div>
            )}
          </div>

          {sourceType === "paste" && (
            <div className="mt-4">
              <Label htmlFor="content">Content *</Label>
              <Textarea
                id="content"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="# My FRD&#10;&#10;Paste markdown or plain text..."
                rows={12}
                required
              />
            </div>
          )}
        </div>

        {/* Target & attribution */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-4">
            Target & Attribution
          </Heading>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="pm_developer_id">PM (submitter) *</Label>
              <Select value={pmDeveloperId} onValueChange={setPmDeveloperId}>
                <Select.Trigger>
                  <Select.Value placeholder="Select a developer" />
                </Select.Trigger>
                <Select.Content>
                  {developers.map((d) => (
                    <Select.Item key={d.id} value={d.id}>
                      {d.full_name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            {clickupAvailable && (
              <>
                <div>
                  <Label htmlFor="clickup_space">ClickUp Space</Label>
                  <Select value={selectedSpace} onValueChange={onSelectSpace}>
                    <Select.Trigger>
                      <Select.Value placeholder="Select a space" />
                    </Select.Trigger>
                    <Select.Content>
                      {spaces.map((s) => (
                        <Select.Item key={s.id} value={s.id}>
                          {s.name}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="clickup_folder">ClickUp Folder</Label>
                  <Select value={selectedFolder} onValueChange={onSelectFolder}>
                    <Select.Trigger>
                      <Select.Value
                        placeholder={
                          selectedSpace ? "Select a folder" : "Pick a space first"
                        }
                      />
                    </Select.Trigger>
                    <Select.Content>
                      {folderlessLists.length > 0 && (
                        <Select.Item value="__none__">
                          (Lists directly in space)
                        </Select.Item>
                      )}
                      {folders.map((f) => (
                        <Select.Item key={f.id} value={f.id}>
                          {f.name}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="clickup_list">ClickUp List *</Label>
                  <Select value={targetListId} onValueChange={onSelectList}>
                    <Select.Trigger>
                      <Select.Value
                        placeholder={
                          selectedFolder ? "Select a list" : "Pick a folder first"
                        }
                      />
                    </Select.Trigger>
                    <Select.Content>
                      {lists.map((l) => (
                        <Select.Item key={l.id} value={l.id}>
                          {l.name}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
              </>
            )}
            <div>
              <Label htmlFor="target_list_id">ClickUp Target List ID *</Label>
              <Input
                id="target_list_id"
                value={targetListId}
                onChange={(e) => setTargetListId(e.target.value)}
                required
              />
              {clickupAvailable && (
                <Text className="text-ui-fg-subtle text-xs mt-1">
                  Auto-filled by the list picker — or type a list id directly.
                  Tasks are created in this list.
                </Text>
              )}
              {(Object.keys(fieldMapping).length > 0 ||
                unmatchedFields.length > 0) && (
                <div className="mt-2 rounded-md bg-ui-bg-subtle px-3 py-2">
                  <Text className="text-ui-fg-subtle text-xs font-medium">
                    Auto field-mapping for this list
                  </Text>
                  {Object.entries(fieldMapping).map(([attr, name]) => (
                    <Text key={attr} className="text-ui-fg-subtle text-xs">
                      {attr} → “{name}”
                    </Text>
                  ))}
                  {unmatchedFields.length > 0 && (
                    <Text className="text-ui-fg-muted text-xs mt-1">
                      No field for: {unmatchedFields.join(", ")} (skipped)
                    </Text>
                  )}
                </div>
              )}
            </div>
            <div>
              <Label htmlFor="target_folder_id">
                ClickUp Folder ID (optional)
              </Label>
              <Input
                id="target_folder_id"
                value={targetFolderId}
                onChange={(e) => setTargetFolderId(e.target.value)}
                placeholder="Grouping/reference only"
              />
            </div>
            <div>
              <Label htmlFor="target_module_id">
                Existing ClickUp Module ID (optional)
              </Label>
              <Input
                id="target_module_id"
                value={targetModuleId}
                onChange={(e) => setTargetModuleId(e.target.value)}
                placeholder="Attach tasks under this module"
              />
            </div>
          </div>

          <div className="mt-4 flex items-start gap-3">
            <Switch
              id="skip_rag"
              checked={skipRag}
              onCheckedChange={setSkipRag}
            />
            <div>
              <Label htmlFor="skip_rag">Skip RAG indexing</Label>
              <Text className="text-ui-fg-subtle text-xs">
                Go straight to decomposition without indexing the document in
                Nerve. Use this if Nerve/OCR is unavailable — decomposition still
                runs on the extracted content.
              </Text>
            </div>
          </div>
        </div>

        {/* ClickUp field values (one-time, applied to every task) */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-1">
            ClickUp Field Values (optional)
          </Heading>
          <Text className="text-ui-fg-subtle mb-4 text-sm">
            Captured once and written to every task&apos;s custom fields on commit.
            Story Points, Components, Specs and Type are derived automatically.
          </Text>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="cf_client">Client</Label>
              {clientOptions.length > 0 ? (
                <Select value={cfClient} onValueChange={setCfClient}>
                  <Select.Trigger>
                    <Select.Value placeholder="Select a client" />
                  </Select.Trigger>
                  <Select.Content>
                    {clientOptions.map((o) => (
                      <Select.Item key={o} value={o}>
                        {o}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              ) : (
                <Input
                  id="cf_client"
                  value={cfClient}
                  onChange={(e) => setCfClient(e.target.value)}
                  placeholder="Pick a list to load options, or type"
                />
              )}
            </div>
            <div>
              <Label htmlFor="cf_project">Project</Label>
              {projectOptions.length > 0 ? (
                <Select value={cfProject} onValueChange={setCfProject}>
                  <Select.Trigger>
                    <Select.Value placeholder="Select a project" />
                  </Select.Trigger>
                  <Select.Content>
                    {projectOptions.map((o) => (
                      <Select.Item key={o} value={o}>
                        {o}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              ) : (
                <Input
                  id="cf_project"
                  value={cfProject}
                  onChange={(e) => setCfProject(e.target.value)}
                  placeholder="Pick a list to load options, or type"
                />
              )}
            </div>
            <div>
              <Label htmlFor="release_tag">Release Tag</Label>
              <Input
                id="release_tag"
                value={releaseTag}
                onChange={(e) => setReleaseTag(e.target.value)}
                placeholder="e.g. v2.4.0"
              />
            </div>
            <div>
              <Label htmlFor="cost_per_point">Cost per story point</Label>
              <Input
                id="cost_per_point"
                type="number"
                min="0"
                value={costPerPoint}
                onChange={(e) => setCostPerPoint(e.target.value)}
                placeholder="100"
              />
              <Text className="text-ui-fg-subtle text-xs mt-1">
                Cost = story points × this rate (0 to skip).
              </Text>
            </div>
            <div className="col-span-2">
              <Label htmlFor="mockup_url">Mockup / Design Doc URL</Label>
              <Input
                id="mockup_url"
                type="url"
                value={mockupUrl}
                onChange={(e) => setMockupUrl(e.target.value)}
                placeholder="https://figma.com/..."
              />
            </div>

            {/* Reviewers + QA (ClickUp Users) */}
            <div>
              <Label>Reviewers</Label>
              <MemberPicker
                members={members}
                selected={reviewers}
                onToggle={(id) => toggleId(reviewers, setReviewers, id)}
              />
            </div>
            <div>
              <Label>QA</Label>
              <MemberPicker
                members={members}
                selected={qa}
                onToggle={(id) => toggleId(qa, setQa, id)}
              />
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <Switch id="billable" checked={billable} onCheckedChange={setBillable} />
            <Label htmlFor="billable">Billable</Label>
          </div>
        </div>

        {/* PM context (metadata) */}
        <div className="px-6 py-6 border-t">
          <Heading level="h2" className="mb-4">
            PM Context (optional)
          </Heading>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="project_code">Project Code</Label>
              <Input
                id="project_code"
                value={projectCode}
                onChange={(e) => setProjectCode(e.target.value)}
                placeholder="e.g. PAY (used in task naming)"
              />
            </div>
            <div>
              <Label htmlFor="phase">Phase</Label>
              <Input
                id="phase"
                value={phase}
                onChange={(e) => setPhase(e.target.value)}
                placeholder="e.g. phase-1"
              />
            </div>
            <div className="col-span-2">
              <Label htmlFor="instructions">Instructions for the AI</Label>
              <Textarea
                id="instructions"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Extra guidance passed to the decomposer..."
                rows={3}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-4 px-6 py-4 border-t">
          <Link to="/mimir/frd">
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </Link>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? (
              "Ingesting..."
            ) : (
              <>
                <PlusMini />
                Ingest FRD
              </>
            )}
          </Button>
        </div>
      </form>
    </Container>
  )
}

export default CreateFrdPage
