import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ModuleGate } from "../../../components/permission-gate"
import {
  Container,
  Heading,
  Button,
  Badge,
  Text,
  IconButton,
  Input,
  Select,
} from "@medusajs/ui"
import { Users, PlusMini, ArrowPath } from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  SkillRadar,
  aggregateAxes,
  type RadarScore,
} from "../../../components/skill-radar"

interface Developer {
  id: string
  full_name: string
  email: string
  current_band: string
  target_band: string
  status: string
  bootstrap_mode: string
  github_username: string | null
}

const statusColors: Record<string, "green" | "orange" | "grey"> = {
  active: "green",
  on_leave: "orange",
  deactivated: "grey",
}

const bandLabels: Record<string, string> = {
  intern: "Intern",
  sde1: "SDE 1",
  sde2: "SDE 2",
  sde3: "SDE 3",
  senior_sde: "Senior SDE",
  tech_lead: "Tech Lead",
  head_of_eng: "Head of Eng",
  cto: "CTO",
}

const DeveloperCard = ({
  dev,
  values,
}: {
  dev: Developer
  values: Record<string, number>
}) => (
  <Link
    to={`/mimir/developers/${dev.id}`}
    className="group hover:bg-ui-bg-base-hover flex flex-col rounded-lg border p-4 transition-colors"
  >
    <div className="mb-1 flex items-start justify-between gap-2">
      <Heading
        level="h3"
        className="text-ui-fg-base group-hover:text-ui-fg-interactive text-base font-semibold leading-tight"
      >
        {dev.full_name}
      </Heading>
      <Badge size="2xsmall" color={statusColors[dev.status] || "grey"}>
        {(dev.status || "unknown").replace(/_/g, " ")}
      </Badge>
    </div>
    <Text size="small" className="text-ui-fg-subtle mb-3">
      {bandLabels[dev.current_band] || dev.current_band}
      {" → "}
      {bandLabels[dev.target_band] || dev.target_band}
    </Text>

    <div className="flex items-center justify-center py-1">
      <SkillRadar values={values} size={190} />
    </div>

    <Text size="xsmall" className="text-ui-fg-muted mt-3 truncate">
      {dev.github_username ? `@${dev.github_username}` : dev.email}
    </Text>
  </Link>
)

const DevelopersPage = () => {
  const navigate = useNavigate()
  const [developers, setDevelopers] = useState<Developer[]>([])
  const [scoresByDev, setScoresByDev] = useState<Record<string, RadarScore[]>>({})
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [offset, setOffset] = useState(0)
  const limit = 24

  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [bandFilter, setBandFilter] = useState<string>("all")

  const fetchDevelopers = async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      })
      // Developers page + all skill scores (aggregated client-side per card).
      const [devRes, scoreRes] = await Promise.all([
        fetch(`/admin/mimir/developers?${params}`),
        fetch(`/admin/mimir/skill-scores?limit=500`),
      ])
      const data = await devRes.json()
      if (!devRes.ok) {
        setError(data.message || data.error || `Error ${devRes.status}`)
        setDevelopers([])
        setCount(0)
        return
      }
      setDevelopers((data.developers || []).filter(Boolean))
      setCount(data.count ?? 0)

      if (scoreRes.ok) {
        const s = await scoreRes.json()
        const grouped: Record<string, RadarScore[]> = {}
        for (const row of s.skill_scores || []) {
          ;(grouped[row.developer_id] ||= []).push({
            axis: row.axis,
            score: row.score,
            confidence: row.confidence,
          })
        }
        setScoresByDev(grouped)
      }
    } catch (err) {
      console.error("Failed to fetch developers:", err)
      setError("Failed to load developers. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchDevelopers()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offset])

  const filtered = useMemo(() => {
    let result = [...developers]
    if (statusFilter !== "all") result = result.filter((d) => d.status === statusFilter)
    if (bandFilter !== "all") result = result.filter((d) => d.current_band === bandFilter)
    if (search) {
      const q = search.toLowerCase()
      result = result.filter(
        (r) =>
          r.full_name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
      )
    }
    return result
  }, [developers, statusFilter, bandFilter, search])

  // Aggregate once per developer whenever scores change — not per card per render.
  const radarByDev = useMemo(() => {
    const out: Record<string, Record<string, number>> = {}
    for (const devId of Object.keys(scoresByDev)) {
      out[devId] = aggregateAxes(scoresByDev[devId] || [])
    }
    return out
  }, [scoresByDev])
  const radarFor = (id: string) => radarByDev[id] ?? aggregateAxes([])

  const pageIndex = Math.floor(offset / limit)
  const pageCount = Math.max(1, Math.ceil(count / limit))

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Developers</Heading>
          <Text className="text-ui-fg-subtle">
            The team roster Mimir assigns tasks from
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchDevelopers}>
            <ArrowPath />
          </IconButton>
          <Link to="/mimir/developers/create">
            <Button variant="primary">
              <PlusMini />
              Add Developer
            </Button>
          </Link>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-2 px-6 py-3 md:flex-row md:items-center">
        <div className="flex-1">
          <Input
            placeholder="Search developers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-full md:w-44">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <Select.Trigger>
              <Select.Value placeholder="Status" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="all">All statuses</Select.Item>
              <Select.Item value="active">Active</Select.Item>
              <Select.Item value="on_leave">On Leave</Select.Item>
              <Select.Item value="deactivated">Deactivated</Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div className="w-full md:w-44">
          <Select value={bandFilter} onValueChange={setBandFilter}>
            <Select.Trigger>
              <Select.Value placeholder="Band" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="all">All bands</Select.Item>
              {Object.entries(bandLabels).map(([value, label]) => (
                <Select.Item key={value} value={value}>
                  {label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      </div>

      {/* Body */}
      {error ? (
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Text className="text-ui-fg-error mb-2">{error}</Text>
          <Button variant="secondary" onClick={fetchDevelopers}>
            Retry
          </Button>
        </div>
      ) : loading ? (
        <div className="px-6 py-10">
          <Text className="text-ui-fg-subtle">Loading…</Text>
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-6 py-10">
          <Text className="text-ui-fg-subtle">No developers match your filters.</Text>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 px-6 py-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((dev) => (
            <DeveloperCard key={dev.id} dev={dev} values={radarFor(dev.id)} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {!error && count > limit && (
        <div className="flex items-center justify-between px-6 py-3">
          <Text size="small" className="text-ui-fg-subtle">
            Page {pageIndex + 1} of {pageCount} · {count} developers
          </Text>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="small"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - limit))}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="small"
              disabled={pageIndex + 1 >= pageCount}
              onClick={() => setOffset(offset + limit)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Mimir — Developers",
  icon: Users,
})

const DevelopersPageGated = () => (
  <ModuleGate resource="mimir_developer" label="Mimir Developers">
    <DevelopersPage />
  </ModuleGate>
)

export default DevelopersPageGated
