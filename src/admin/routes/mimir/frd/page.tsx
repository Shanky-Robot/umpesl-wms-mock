import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ModuleGate } from "../../../components/permission-gate"
import {
  Container,
  Heading,
  Button,
  Badge,
  Text,
  IconButton,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import type { FilterDefinition } from "../../../types/data-grid.types"
import { DocumentText, PlusMini, ArrowPath } from "@medusajs/icons"
import { useEffect, useState, useMemo } from "react"
import { Link, useNavigate } from "react-router-dom"

interface FrdDraft {
  id: string
  pm_developer_id: string
  source_type: string
  source_url: string | null
  status: string
  nerve_summary: string | null
  committed_at: string | null
  created_at: string
}

const statusColors: Record<
  string,
  "green" | "blue" | "orange" | "red" | "grey" | "purple"
> = {
  drafting: "grey",
  ready_for_review: "blue",
  committing: "orange",
  committed: "green",
  abandoned: "grey",
  failed: "red",
}

const sourceLabels: Record<string, string> = {
  google_doc: "Google Doc",
  confluence: "Confluence",
  clickup_doc: "ClickUp Doc",
  pdf: "PDF",
  paste: "Paste",
}

const columnHelper = createDataTableColumnHelper<FrdDraft>()

const FrdListPage = () => {
  const navigate = useNavigate()
  const [drafts, setDrafts] = useState<FrdDraft[]>([])
  const [devNames, setDevNames] = useState<Record<string, string>>({})
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [offset, setOffset] = useState(0)
  const [limit, setLimit] = useState(20)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: limit,
  })

  const fetchDrafts = async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      })
      const response = await fetch(`/admin/mimir/frd?${params}`)
      const data = await response.json()
      if (!response.ok) {
        setError(data.message || data.error || `Error ${response.status}`)
        setDrafts([])
        setCount(0)
        return
      }
      setDrafts((data.frd_drafts || []).filter(Boolean))
      setCount(data.count ?? 0)
    } catch (err) {
      console.error("Failed to fetch FRD drafts:", err)
      setError("Failed to load FRDs. Check the console for details.")
    } finally {
      setLoading(false)
    }
  }

  // Resolve PM names once for display (id → full_name).
  const fetchDevelopers = async () => {
    try {
      const response = await fetch("/admin/mimir/developers?limit=100")
      const data = await response.json()
      if (!response.ok) return
      const map: Record<string, string> = {}
      for (const d of data.developers || []) map[d.id] = d.full_name
      setDevNames(map)
    } catch {
      // Non-fatal — fall back to showing the id.
    }
  }

  useEffect(() => {
    fetchDrafts()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offset, limit])

  useEffect(() => {
    fetchDevelopers()
  }, [])

  useEffect(() => {
    setOffset(pagination.pageIndex * pagination.pageSize)
    // `limit` drives the fetch, so it has to track the selected page size -
    // otherwise choosing 50 still requests 20 rows while the footer sizes
    // its pages at 50.
    setLimit(pagination.pageSize)
  }, [pagination.pageIndex, pagination.pageSize])

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: "title",
        header: "FRD",
        cell: ({ row }) => {
          const summary = row.original.nerve_summary || ""
          const title =
            summary.split("\n")[0].slice(0, 70) ||
            `${sourceLabels[row.original.source_type] ?? row.original.source_type} FRD`
          return (
            <Link
              to={`/mimir/frd/${row.original.id}`}
              className="text-ui-fg-interactive hover:underline"
            >
              {title}
            </Link>
          )
        },
      }),
      columnHelper.accessor("source_type", {
        header: "Source",
        enableSorting: true,
        sortLabel: "Source",
        cell: ({ getValue }) => (
          <>{sourceLabels[getValue()] || getValue() || "-"}</>
        ),
      }),
      columnHelper.accessor("pm_developer_id", {
        header: "PM",
        cell: ({ getValue }) => (
          <Text className="text-ui-fg-subtle text-sm">
            {devNames[getValue()] || getValue() || "-"}
          </Text>
        ),
      }),
      columnHelper.accessor("status", {
        header: "Status",
        enableSorting: true,
        sortLabel: "Status",
        cell: ({ getValue }) => (
          <Badge color={statusColors[getValue()] || "grey"}>
            {(getValue() || "unknown").replace(/_/g, " ")}
          </Badge>
        ),
      }),
      columnHelper.accessor("created_at", {
        header: "Created",
        enableSorting: true,
        sortLabel: "Created",
        cell: ({ getValue }) => (
          <>{getValue() ? new Date(getValue()).toLocaleDateString() : "-"}</>
        ),
      }),
      columnHelper.accessor("committed_at", {
        header: "Committed",
        cell: ({ getValue }) => {
          const v = getValue()
          return <>{v ? new Date(v).toLocaleDateString() : "-"}</>
        },
      }),
    ],
    [devNames]
  )

  const filterDefinitions: FilterDefinition[] = [
    {
      field: "status",
      label: "Status",
      type: "select",
      options: [
        { label: "Drafting", value: "drafting" },
        { label: "Ready for Review", value: "ready_for_review" },
        { label: "Committing", value: "committing" },
        { label: "Committed", value: "committed" },
        { label: "Abandoned", value: "abandoned" },
        { label: "Failed", value: "failed" },
      ],
    },
    {
      field: "source_type",
      label: "Source",
      type: "select",
      options: [
        { label: "Google Doc", value: "google_doc" },
        { label: "Confluence", value: "confluence" },
        { label: "ClickUp Doc", value: "clickup_doc" },
        { label: "PDF", value: "pdf" },
        { label: "Paste", value: "paste" },
      ],
    },
  ]

  const processed = useMemo(() => {
    let result = [...drafts]
    for (const [field, value] of Object.entries(filtering)) {
      if (!value) continue
      result = result.filter((row) => {
        const cellVal = String(
          (row as unknown as Record<string, unknown>)[field] ?? ""
        ).toLowerCase()
        if (typeof value === "string") return cellVal.includes(value.toLowerCase())
        if (typeof value === "object" && "$eq" in value)
          return cellVal === String(value.$eq).toLowerCase()
        return true
      })
    }
    if (search) {
      const q = search.toLowerCase()
      result = result.filter((r) =>
        (r.nerve_summary || "").toLowerCase().includes(q)
      )
    }
    if (sorting) {
      const { id, desc } = sorting
      result.sort((a, b) => {
        const aVal = String((a as unknown as Record<string, unknown>)[id] ?? "")
        const bVal = String((b as unknown as Record<string, unknown>)[id] ?? "")
        const cmp = aVal.localeCompare(bVal, undefined, { numeric: true })
        return desc ? -cmp : cmp
      })
    }
    return result
  }, [drafts, filtering, sorting, search])

  const table = useDataTable({
    data: processed,
    columns,
    getRowId: (row) => row.id,
    rowCount: count,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => navigate(`/mimir/frd/${row.id}`),
  })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">FRDs</Heading>
          <Text className="text-ui-fg-subtle">
            Functional Requirement Documents ingested into Mimir
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchDrafts}>
            <ArrowPath />
          </IconButton>
          <Link to="/mimir/frd/create">
            <Button variant="primary">
              <PlusMini />
              Ingest FRD
            </Button>
          </Link>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Text className="text-ui-fg-error mb-2">{error}</Text>
          <Button variant="secondary" onClick={fetchDrafts}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="nerve_summary"
            searchPlaceholder="Search FRDs..."
            savedViewsKey="mimir-frd-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Mimir — FRDs",
  icon: DocumentText,
})

const FrdListPageGated = () => (
  <ModuleGate resource="mimir_frd_draft" label="Mimir FRDs">
    <FrdListPage />
  </ModuleGate>
)

export default FrdListPageGated
