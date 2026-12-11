import { useEffect, useState, useCallback, useMemo } from "react"
import {
  Container,
  Heading,
  Text,
  Button,
  Badge,
  toast,
  Toaster,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import type { FilterDefinition } from "../../../../types/data-grid.types"
import { PlusMini } from "@medusajs/icons"
import { defineRouteConfig } from "@medusajs/admin-sdk"
import { AUTH_IDENTITY_SECTION } from "../constants"
import { ModuleGate } from "../../../../components/permission-gate"
import { Link } from "react-router-dom"

interface FieldDefinition {
  id: string
  module: string
  field_name: string
  display_name: string
  description: string | null
  field_type: string
  sensitivity: string
  category: string | null
  default_permission: string
  mask_config: unknown
  is_active: boolean
  sort_order: number
  created_at: string
}

const SENSITIVITY_COLORS: Record<string, "grey" | "blue" | "orange" | "red" | "purple"> = {
  public: "grey",
  internal: "blue",
  confidential: "orange",
  restricted: "red",
  secret: "purple",
}

const PERMISSION_COLORS: Record<string, "grey" | "red" | "orange" | "blue" | "green" | "purple"> = {
  hidden: "red",
  masked: "orange",
  view: "blue",
  edit: "green",
  full: "purple",
}

const DEFAULT_PAGE_SIZE = 10

const columnHelper = createDataTableColumnHelper<FieldDefinition>()

const columns = [
  columnHelper.accessor("module", {
    header: "Module",
    enableSorting: true,
    sortLabel: "Module",
    cell: ({ getValue }) => (
      <Text className="font-medium text-sm">
        {getValue().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
      </Text>
    ),
  }),
  columnHelper.accessor("field_name", {
    header: "Field",
    enableSorting: true,
    sortLabel: "Field",
    cell: ({ getValue }) => (
      <Text className="font-mono text-sm">{getValue()}</Text>
    ),
  }),
  columnHelper.accessor("display_name", {
    header: "Display Name",
    enableSorting: true,
    sortLabel: "Display Name",
    cell: ({ row }) => (
      <div>
        <Text className="text-sm">{row.original.display_name}</Text>
        {row.original.description && (
          <Text className="text-ui-fg-muted text-xs">
            {row.original.description}
          </Text>
        )}
      </div>
    ),
  }),
  columnHelper.accessor("field_type", {
    header: "Type",
    enableSorting: true,
    sortLabel: "Type",
    cell: ({ getValue }) => (
      <Badge color="grey" size="small">
        {getValue()}
      </Badge>
    ),
  }),
  columnHelper.accessor("category", {
    header: "Category",
    enableSorting: true,
    sortLabel: "Category",
    cell: ({ getValue }) => (
      <Text className="text-ui-fg-subtle text-sm">
        {getValue() || "-"}
      </Text>
    ),
  }),
  columnHelper.accessor("sensitivity", {
    header: "Sensitivity",
    enableSorting: true,
    sortLabel: "Sensitivity",
    cell: ({ getValue }) => (
      <Badge
        color={SENSITIVITY_COLORS[getValue()] || "grey"}
        size="small"
      >
        {getValue()}
      </Badge>
    ),
  }),
  columnHelper.accessor("default_permission", {
    header: "Default Permission",
    enableSorting: true,
    sortLabel: "Default Permission",
    cell: ({ getValue }) => (
      <Badge
        color={PERMISSION_COLORS[getValue()] || "grey"}
        size="small"
      >
        {getValue()}
      </Badge>
    ),
  }),
  columnHelper.display({
    id: "actions",
    header: "Actions",
    cell: ({ row }) => (
      <Link to={`/settings/access/field-definitions/${row.original.id}`}>
        <Button variant="transparent" size="small">
          Edit
        </Button>
      </Link>
    ),
  }),
]

const filterDefinitions: FilterDefinition[] = [
  {
    field: "field_name",
    label: "Field Name",
    type: "text",
    placeholder: "Filter by field name...",
  },
  {
    field: "module",
    label: "Module",
    type: "select",
    options: [
      { label: "Purchase Orders", value: "purchase_order" },
      { label: "Vendors", value: "vendor" },
      { label: "Contracts", value: "contract" },
      { label: "Documents", value: "document" },
    ],
  },
  {
    field: "sensitivity",
    label: "Sensitivity",
    type: "select",
    options: [
      { label: "Public", value: "public" },
      { label: "Internal", value: "internal" },
      { label: "Confidential", value: "confidential" },
      { label: "Restricted", value: "restricted" },
      { label: "Secret", value: "secret" },
    ],
  },
  {
    field: "default_permission",
    label: "Default Permission",
    type: "select",
    options: [
      { label: "Hidden", value: "hidden" },
      { label: "Masked", value: "masked" },
      { label: "View", value: "view" },
      { label: "Edit", value: "edit" },
      { label: "Full", value: "full" },
    ],
  },
  {
    field: "category",
    label: "Category",
    type: "text",
    placeholder: "Filter by category...",
  },
]

const FieldDefinitionsPage = () => {
  const [definitions, setDefinitions] = useState<FieldDefinition[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)
  const [seeding, setSeeding] = useState(false)

  // DataTable state
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_PAGE_SIZE,
  })

  const fetchDefinitions = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      params.set("limit", String(pagination.pageSize))
      params.set("offset", String(offset))

      const response = await fetch(`/admin/field-definitions?${params}`)
      const data = await response.json()
      setDefinitions(data.definitions || [])
      setCount(data.count || 0)
    } catch {
      toast.error("Failed to load field definitions")
    } finally {
      setLoading(false)
    }
  }, [offset, pagination.pageSize])

  useEffect(() => {
    fetchDefinitions()
  }, [fetchDefinitions])

  useEffect(() => {
    setOffset(pagination.pageIndex * pagination.pageSize)
  }, [pagination.pageIndex, pagination.pageSize])

  const handleSeed = async () => {
    setSeeding(true)
    try {
      const response = await fetch("/admin/field-definitions/seed", {
        method: "POST",
      })
      const data = await response.json()
      toast.success(data.message)
      fetchDefinitions()
    } catch {
      toast.error("Failed to seed field definitions")
    } finally {
      setSeeding(false)
    }
  }

  // Client-side search/filter/sort
  const processedDefinitions = useMemo(() => {
    let result = [...definitions]

    if (search.trim()) {
      const term = search.toLowerCase()
      result = result.filter(
        (def) =>
          def.field_name.toLowerCase().includes(term) ||
          def.display_name.toLowerCase().includes(term) ||
          def.module.toLowerCase().includes(term) ||
          (def.description && def.description.toLowerCase().includes(term)) ||
          (def.category && def.category.toLowerCase().includes(term))
      )
    }

    for (const [field, value] of Object.entries(filtering)) {
      if (!value) continue
      result = result.filter((row) => {
        const cellVal = String(
          (row as unknown as Record<string, unknown>)[field] ?? ""
        ).toLowerCase()
        if (typeof value === "string") return cellVal.includes(value.toLowerCase())
        if (typeof value === "object" && "$eq" in value) return cellVal === String(value.$eq).toLowerCase()
        return true
      })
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
  }, [definitions, search, filtering, sorting])

  const table = useDataTable({
    data: processedDefinitions,
    columns,
    getRowId: (row) => row.id,
    rowCount: count,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Field Definitions</Heading>
          <Text className="text-ui-fg-subtle">
            Manage which fields are permission-controlled and their default
            access levels
          </Text>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="small"
            onClick={handleSeed}
            disabled={seeding}
          >
            {seeding ? "Seeding..." : "Seed Defaults"}
          </Button>
        </div>
      </div>

      {/* DataTable */}
      {definitions.length === 0 && !loading ? (
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Text className="text-ui-fg-subtle">No field definitions found</Text>
          <Text className="text-ui-fg-muted mb-4 text-sm">
            Click &quot;Seed Defaults&quot; to create default field definitions for all
            modules
          </Text>
          <Button variant="primary" onClick={handleSeed} disabled={seeding}>
            <PlusMini /> Seed Defaults
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="field_name"
            searchPlaceholder="Search fields..."
            savedViewsKey="field-definitions-views"
            csvExport={{
              fetchAll: async () => {
                const params = new URLSearchParams()
                params.set("limit", "10000")
                params.set("offset", "0")
                const resp = await fetch(`/admin/field-definitions?${params}`, {
                  credentials: "include",
                })
                const data = await resp.json()
                return (data.definitions ?? []) as FieldDefinition[]
              },
              columns: [
                { header: "Module", field: "module" },
                { header: "Field Name", field: "field_name" },
                { header: "Display Label", field: "display_label" },
                { header: "Type", field: "field_type" },
                { header: "Sensitivity", field: "sensitivity_level" },
                { header: "Description", field: "description" },
              ],
              filename: `field-definitions-${new Date().toISOString().slice(0, 10)}.csv`,
            }}
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Field Definitions",
  section: AUTH_IDENTITY_SECTION,
  rank: 130,
})

const FieldDefinitionsPageGated = () => (
  <ModuleGate resource="role" label="Field Definitions">
    <FieldDefinitionsPage />
  </ModuleGate>
)

export default FieldDefinitionsPageGated
