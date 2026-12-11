import {
  Container,
  Heading,
  Button,
  Text,
  Input,
  Label,
  Select,
  toast,
  Toaster,
} from "@medusajs/ui"
import { ArrowUturnLeft, PlusMini } from "@medusajs/icons"
import { useEffect, useState, type KeyboardEvent } from "react"
import { Link, useNavigate } from "react-router-dom"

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

// How the developer is linked to a ClickUp user id.
//  - member: pick an existing workspace member (fetched from ClickUp)
//  - invite: match-or-invite on submit (Enterprise-only; falls back to pending)
//  - manual: type the id by hand
type LinkMode = "member" | "invite" | "manual"

interface ClickUpMember {
  id: number
  username: string | null
  email: string | null
}

const CreateDeveloperPage = () => {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // ClickUp linking
  const [linkMode, setLinkMode] = useState<LinkMode>("member")
  const [members, setMembers] = useState<ClickUpMember[]>([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [clickupAvailable, setClickupAvailable] = useState(true)
  const [selectedMemberId, setSelectedMemberId] = useState("")

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    clickup_user_id: "",
    github_username: "",
    current_band: "sde1",
    target_band: "sde2",
    bootstrap_mode: "new_hire",
    status: "active",
    joined_date: "",
  })

  const set = (field: string, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }))

  // Load ClickUp members so ids can be picked instead of pasted. If ClickUp
  // isn't configured (503) fall back to manual entry.
  useEffect(() => {
    ;(async () => {
      setMembersLoading(true)
      try {
        const res = await fetch("/admin/mimir/clickup/members")
        const data = await res.json()
        if (res.ok) {
          setMembers(data.members || [])
          setClickupAvailable(true)
        } else {
          setClickupAvailable(false)
          setLinkMode("manual")
        }
      } catch {
        setClickupAvailable(false)
        setLinkMode("manual")
      } finally {
        setMembersLoading(false)
      }
    })()
  }, [])

  // When picking an existing member, mirror the choice into clickup_user_id so a
  // single field remains the source of truth for the normal create path.
  const onSelectMember = (idStr: string) => {
    setSelectedMemberId(idStr)
    set("clickup_user_id", idStr)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      e.preventDefault()
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // member / manual modes require an explicit ClickUp id — guard both here so
    // member-mode (a Select, which `required` can't cover) can't POST an empty id.
    if (clickupIdRequired && !form.clickup_user_id.trim()) {
      const msg =
        linkMode === "member"
          ? "Select a ClickUp member."
          : "Enter a ClickUp User ID."
      setError(msg)
      toast.error(msg)
      return
    }

    setLoading(true)
    setError(null)

    const joinedIso = form.joined_date
      ? new Date(form.joined_date).toISOString()
      : new Date().toISOString()

    const shared = {
      full_name: form.full_name,
      email: form.email,
      github_username: form.github_username || null,
      current_band: form.current_band,
      target_band: form.target_band,
      bootstrap_mode: form.bootstrap_mode,
      status: form.status,
      joined_date: joinedIso,
    }

    try {
      if (linkMode === "invite") {
        // Match-or-invite flow. The endpoint always creates the developer,
        // linking to a real id when possible and falling back to pending.
        const response = await fetch("/admin/mimir/developers/from-clickup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...shared, invite: true }),
        })
        const data = await response.json()
        if (!response.ok) {
          throw new Error(
            data.error?.message || data.message || "Failed to create developer"
          )
        }
        if (data.clickup?.linked) {
          toast.success(
            `Developer created and linked to ClickUp (${data.clickup.method})`
          )
        } else {
          toast.warning(
            data.clickup?.message ||
              "Developer created with a pending ClickUp link"
          )
        }
        navigate(`/mimir/developers/${data.developer.id}`)
        return
      }

      // member / manual → normal create with an explicit clickup_user_id.
      const response = await fetch("/admin/mimir/developers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...shared, clickup_user_id: form.clickup_user_id }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.message || data.error || "Failed to create developer")
      }
      toast.success("Developer created")
      navigate(`/mimir/developers/${data.developer.id}`)
    } catch (err) {
      const message = (err as Error).message
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  const clickupIdRequired = linkMode === "manual" || linkMode === "member"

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
            <Heading level="h1">Add Developer</Heading>
            <Text className="text-ui-fg-subtle">
              Onboard a developer into the Mimir roster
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

        <div className="px-6 py-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="full_name">Full Name *</Label>
              <Input
                id="full_name"
                value={form.full_name}
                onChange={(e) => set("full_name", e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                required
              />
            </div>

            {/* ── ClickUp linking ── */}
            <div>
              <Label htmlFor="link_mode">ClickUp Link *</Label>
              <Select
                value={linkMode}
                onValueChange={(v) => setLinkMode(v as LinkMode)}
              >
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="member" disabled={!clickupAvailable}>
                    Pick existing ClickUp member
                  </Select.Item>
                  <Select.Item value="invite" disabled={!clickupAvailable}>
                    Match or invite to ClickUp
                  </Select.Item>
                  <Select.Item value="manual">Enter ClickUp User ID</Select.Item>
                </Select.Content>
              </Select>
              {!clickupAvailable && (
                <Text className="text-ui-fg-subtle text-xs mt-1">
                  ClickUp isn&apos;t configured — enter the id manually.
                </Text>
              )}
            </div>

            {linkMode === "member" && (
              <div>
                <Label htmlFor="clickup_member">ClickUp Member *</Label>
                <Select value={selectedMemberId} onValueChange={onSelectMember}>
                  <Select.Trigger>
                    <Select.Value
                      placeholder={
                        membersLoading ? "Loading members…" : "Select a member"
                      }
                    />
                  </Select.Trigger>
                  <Select.Content>
                    {members.map((m) => (
                      <Select.Item key={m.id} value={String(m.id)}>
                        {(m.username || m.email || String(m.id)) +
                          (m.email ? ` (${m.email})` : "")}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </div>
            )}

            {linkMode === "manual" && (
              <div>
                <Label htmlFor="clickup_user_id">ClickUp User ID *</Label>
                <Input
                  id="clickup_user_id"
                  value={form.clickup_user_id}
                  onChange={(e) => set("clickup_user_id", e.target.value)}
                  required={clickupIdRequired}
                />
              </div>
            )}

            {linkMode === "invite" && (
              <div className="flex items-end">
                <Text className="text-ui-fg-subtle text-xs">
                  On create: links to a matching workspace member, else sends a
                  ClickUp invite (Enterprise plan). If neither is possible, the
                  developer is created with a pending link you can set later.
                </Text>
              </div>
            )}

            <div>
              <Label htmlFor="github_username">GitHub Username</Label>
              <Input
                id="github_username"
                value={form.github_username}
                onChange={(e) => set("github_username", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="current_band">Current Band *</Label>
              <Select
                value={form.current_band}
                onValueChange={(v) => set("current_band", v)}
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
              <Label htmlFor="target_band">Target Band *</Label>
              <Select
                value={form.target_band}
                onValueChange={(v) => set("target_band", v)}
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
              <Label htmlFor="bootstrap_mode">Bootstrap Mode *</Label>
              <Select
                value={form.bootstrap_mode}
                onValueChange={(v) => set("bootstrap_mode", v)}
              >
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="new_hire">New Hire</Select.Item>
                  <Select.Item value="existing_no_data">
                    Existing — No Data
                  </Select.Item>
                  <Select.Item value="existing_with_history">
                    Existing — With History
                  </Select.Item>
                </Select.Content>
              </Select>
            </div>
            <div>
              <Label htmlFor="status">Status</Label>
              <Select value={form.status} onValueChange={(v) => set("status", v)}>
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
            <div>
              <Label htmlFor="joined_date">Joined Date</Label>
              <Input
                id="joined_date"
                type="date"
                value={form.joined_date}
                onChange={(e) => set("joined_date", e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-4 px-6 py-4 border-t">
          <Link to="/mimir/developers">
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </Link>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? (
              "Creating..."
            ) : (
              <>
                <PlusMini />
                Create Developer
              </>
            )}
          </Button>
        </div>
      </form>
    </Container>
  )
}

export default CreateDeveloperPage
