import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  DataTable,
  Heading,
  IconButton,
  Text,
  createDataTableColumnHelper,
  useDataTable,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import { ArrowPath, PlusMini, ReceiptPercent } from "@medusajs/icons"
import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { useDistributionLookups } from "../../hooks/use-distribution-lookups"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * Indents — store → warehouse stock requests (F4.1 FR-11…FR-14).
 *
 * **What a store user sees here is the visible proof that store scoping works.**
 * No filtering happens in this component: the list is scoped server-side by
 * Cerbos against the caller's `UserLocation` assignments (SC-1). A second
 * implementation of the same rule in the browser would be a place for the two to
 * disagree — and the browser would be the one that could be bypassed.
 */

interface Indent {
  id: string
  indent_number: string
  store_location_id: string
  warehouse_location_id: string
  status: string
  requested_date: string
  required_by_date: string | null
  requested_by: string
  approved_by: string | null
  created_at: string
}

interface IndentsResponse {
  indents: Indent[]
  count: number
}

const statusColors: Record<
  string,
  "green" | "blue" | "orange" | "red" | "grey" | "purple"
> = {
  draft: "grey",
  submitted: "blue",
  approved: "green",
  partially_fulfilled: "orange",
  fulfilled: "purple",
  cancelled: "red",
}

const formatDate = (value: string | null): string =>
  value ? new Date(value).toLocaleDateString() : "—"

const columnHelper = createDataTableColumnHelper<
  Indent & { store_name: string; warehouse_name: string }
>()

const filterDefinitions: FilterDefinition[] = [
  {
    field: "indent_number",
    label: "Indent No.",
    type: "text",
    placeholder: "Filter by indent number...",
  },
  {
    field: "status",
    label: "Status",
    type: "select",
    options: [
      { label: "Draft", value: "draft" },
      { label: "Submitted", value: "submitted" },
      { label: "Approved", value: "approved" },
      { label: "Partially Fulfilled", value: "partially_fulfilled" },
      { label: "Fulfilled", value: "fulfilled" },
      { label: "Cancelled", value: "cancelled" },
    ],
  },
  {
    field: "requested_date",
    label: "Requested",
    type: "date",
  },
]

const IndentsPage = () => {
  const navigate = useNavigate()
  const { locationName, loading: lookupsLoading } = useDistributionLookups()

  const [indents, setIndents] = useState<Indent[]>([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })

  const fetchIndents = async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        limit: String(pagination.pageSize),
        offset: String(pagination.pageIndex * pagination.pageSize),
      })

      const response = await fetch(`/admin/indents?${params}`, {
        credentials: "include",
      })
      if (!response.ok) {
        throw new Error("Could not load indents")
      }

      const data: IndentsResponse = await response.json()
      setIndents(data.indents)
      setCount(data.count)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load indents")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchIndents()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.pageIndex, pagination.pageSize])

  const columns = useMemo(
    () => [
      columnHelper.accessor("indent_number", {
        header: "Indent No.",
        enableSorting: true,
        sortLabel: "Indent No.",
        cell: ({ getValue, row }) => (
          <Link
            to={`/indents/${row.original.id}`}
            className="text-ui-fg-interactive hover:underline"
          >
            {getValue()}
          </Link>
        ),
      }),
      columnHelper.accessor("store_name", {
        header: "Store",
        enableSorting: true,
        sortLabel: "Store",
      }),
      columnHelper.accessor("warehouse_name", {
        header: "Warehouse",
        enableSorting: true,
        sortLabel: "Warehouse",
      }),
      columnHelper.accessor("status", {
        header: "Status",
        enableSorting: true,
        sortLabel: "Status",
        cell: ({ getValue }) => (
          <Badge color={statusColors[getValue()] ?? "grey"}>
            {getValue().replace(/_/g, " ")}
          </Badge>
        ),
      }),
      columnHelper.accessor("requested_date", {
        header: "Requested",
        enableSorting: true,
        sortLabel: "Requested",
        cell: ({ getValue }) => formatDate(getValue()),
      }),
      columnHelper.accessor("required_by_date", {
        header: "Required By",
        enableSorting: true,
        sortLabel: "Required By",
        cell: ({ getValue }) => formatDate(getValue()),
      }),
    ],
    []
  )

  /** Location ids resolved to names so the table is searchable by what is shown. */
  const rows = useMemo(
    () =>
      indents.map((indent) => ({
        ...indent,
        store_name: locationName(indent.store_location_id),
        warehouse_name: locationName(indent.warehouse_location_id),
      })),
    [indents, locationName]
  )

  const processed = useMemo(
    () =>
      applyTableFilters(rows, {
        search,
        searchFields: ["indent_number", "store_name", "warehouse_name", "status"],
        filtering,
        sorting,
      }),
    [rows, search, filtering, sorting]
  )

  const table = useDataTable({
    data: processed,
    columns,
    getRowId: (row) => row.id,
    rowCount: count,
    isLoading: loading || lookupsLoading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => navigate(`/indents/${row.id}`),
  })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Indents</Heading>
          <Text className="text-ui-fg-subtle">
            Store requests for stock from the warehouse
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchIndents}>
            <ArrowPath />
          </IconButton>
          <PermissionGate resource="indent" action="create">
            <Link to="/indents/create">
              <Button variant="primary">
                <PlusMini />
                Raise Indent
              </Button>
            </Link>
          </PermissionGate>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-3 px-6 py-8">
          <Text className="text-ui-fg-error">{error}</Text>
          <Button variant="secondary" onClick={fetchIndents}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="indent_number"
            searchPlaceholder="Search indents..."
            savedViewsKey="indents-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Indents",
  icon: ReceiptPercent,
})

const IndentsPageGated = () => (
  <ModuleGate resource="indent" label="Indents">
    <IndentsPage />
  </ModuleGate>
)

export default IndentsPageGated
