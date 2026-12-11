import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  DataTable,
  Drawer,
  Heading,
  IconButton,
  Input,
  Label,
  Switch,
  Text,
  Toaster,
  createDataTableColumnHelper,
  toast,
  useDataTable,
} from "@medusajs/ui"
import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import { ArrowPath, Buildings, PlusMini } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { unwrapRow } from "../../lib/unwrap-row"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * Warehouses and stores (F5.1 J1, S-01/S-02).
 *
 * **This screen is a precondition for the replenishment engine, not a
 * convenience.** `location_profile.parent_location_id` is what tells the demand
 * service which stores a warehouse serves — and warehouse demand is the sum of
 * those stores. Until it can be set from the dashboard, the engine's most
 * important input is a SQL insert.
 *
 * A store with no parent contributes to no warehouse's demand. That is the
 * failure this screen exists to make visible.
 */

interface LocationRow {
  id: string
  stock_location_id: string
  location_type: "warehouse" | "store"
  code: string
  parent_location_id: string | null
  is_active: boolean
  name: string
  parent_name: string
  served_count: number
}

const columnHelper = createDataTableColumnHelper<LocationRow>()

const filterDefinitions: FilterDefinition[] = [
  { field: "code", label: "Code", type: "text", placeholder: "Filter by code…" },
  {
    field: "location_type",
    label: "Type",
    type: "select",
    options: [
      { label: "Warehouse", value: "warehouse" },
      { label: "Store", value: "store" },
    ],
  },
  {
    field: "is_active",
    label: "Active",
    type: "select",
    options: [
      { label: "Active", value: "true" },
      { label: "Inactive", value: "false" },
    ],
  },
]

const LocationsPage = () => {
  const navigate = useNavigate()
  const [locations, setLocations] = useState<LocationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState<"warehouse" | "store" | null>(null)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 25,
  })

  const fetchLocations = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch("/admin/locations?limit=200", {
        credentials: "include",
      })
      if (!response.ok) {
        throw new Error("Could not load locations")
      }
      const data = await response.json()

      const raw = (data.locations ?? []) as (LocationRow & {
        stock_location?: { name?: string } | null
      })[]

      const nameById = new Map(
        raw.map((l) => [
          l.stock_location_id,
          l.stock_location?.name ?? l.code,
        ])
      )

      setLocations(
        raw.map((location) => ({
          ...location,
          name: nameById.get(location.stock_location_id) ?? location.code,
          parent_name: location.parent_location_id
            ? (nameById.get(location.parent_location_id) ?? "—")
            : "—",
          served_count: raw.filter(
            (other) => other.parent_location_id === location.stock_location_id
          ).length,
        }))
      )
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load locations"
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLocations()
  }, [fetchLocations])

  const warehouses = useMemo(
    () => locations.filter((l) => l.location_type === "warehouse"),
    [locations]
  )

  const columns = useMemo(
    () => [
      columnHelper.accessor("code", {
        header: "Code",
        enableSorting: true,
        sortLabel: "Code",
        cell: ({ getValue, row }) => (
          <Link
            to={`/locations/${row.original.stock_location_id}`}
            className="text-ui-fg-interactive hover:underline"
          >
            {getValue()}
          </Link>
        ),
      }),
      columnHelper.accessor("name", {
        header: "Name",
        enableSorting: true,
        sortLabel: "Name",
      }),
      columnHelper.accessor("location_type", {
        header: "Type",
        enableSorting: true,
        sortLabel: "Type",
        cell: ({ getValue }) => (
          <Badge color={getValue() === "warehouse" ? "blue" : "grey"}>
            {getValue()}
          </Badge>
        ),
      }),
      columnHelper.accessor("parent_name", {
        header: "Supplied by",
        cell: ({ row }) =>
          row.original.location_type === "store" ? (
            row.original.parent_location_id ? (
              <Text>{row.original.parent_name}</Text>
            ) : (
              // A store with no parent contributes to no warehouse's demand.
              // The engine will under-order for every item this store sells.
              <Badge color="red">no warehouse</Badge>
            )
          ) : (
            <Text className="text-ui-fg-muted">—</Text>
          ),
      }),
      columnHelper.accessor("served_count", {
        header: "Serves",
        cell: ({ row }) =>
          row.original.location_type === "warehouse" ? (
            <Text className="tabular-nums">
              {row.original.served_count} store
              {row.original.served_count === 1 ? "" : "s"}
            </Text>
          ) : (
            <Text className="text-ui-fg-muted">—</Text>
          ),
      }),
      columnHelper.accessor("is_active", {
        header: "Status",
        enableSorting: true,
        sortLabel: "Status",
        cell: ({ getValue }) => (
          <Badge color={getValue() ? "green" : "grey"}>
            {getValue() ? "active" : "inactive"}
          </Badge>
        ),
      }),
    ],
    []
  )

  const processed = useMemo(
    () =>
      applyTableFilters(locations, {
        search,
        searchFields: ["code", "name", "location_type"],
        filtering,
        sorting,
      }),
    [locations, search, filtering, sorting]
  )

  const table = useDataTable({
    data: processed,
    columns,
    getRowId: (row) => row.stock_location_id,
    // `data` holds the full result set, so the table paginates it
    // itself and derives the total from it.
    manualPagination: false,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) =>
      navigate(`/locations/${unwrapRow(row).stock_location_id}`),
  })

  const orphanStores = locations.filter(
    (l) => l.location_type === "store" && !l.parent_location_id
  ).length

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Locations</Heading>
          <Text className="text-ui-fg-subtle">
            {orphanStores > 0
              ? `${orphanStores} store${orphanStores === 1 ? "" : "s"} not assigned to a warehouse — their demand is invisible to replenishment`
              : `${warehouses.length} warehouse${warehouses.length === 1 ? "" : "s"}, ${locations.length - warehouses.length} stores`}
          </Text>
        </div>
        <div className="flex gap-2">
          <IconButton variant="transparent" onClick={fetchLocations}>
            <ArrowPath />
          </IconButton>
          <PermissionGate resource="location_profile" action="create">
            <Button variant="secondary" onClick={() => setCreating("warehouse")}>
              <PlusMini />
              Warehouse
            </Button>
            <Button variant="primary" onClick={() => setCreating("store")}>
              <PlusMini />
              Store
            </Button>
          </PermissionGate>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-3 px-6 py-8">
          <Text className="text-ui-fg-error">{error}</Text>
          <Button variant="secondary" onClick={fetchLocations}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="code"
            searchPlaceholder="Search locations…"
            savedViewsKey="locations-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}

      {creating && (
        <CreateLocationDrawer
          type={creating}
          warehouses={warehouses}
          onClose={() => setCreating(null)}
          onSaved={() => {
            setCreating(null)
            fetchLocations()
          }}
        />
      )}
    </Container>
  )
}

/**
 * Add a warehouse or a store.
 *
 * A store requires a supplying warehouse. Making it optional would let someone
 * create a store whose sales never reach any warehouse's demand — an omission
 * that produces no error and quietly under-orders forever.
 */
const CreateLocationDrawer = ({
  type,
  warehouses,
  onClose,
  onSaved,
}: {
  type: "warehouse" | "store"
  warehouses: LocationRow[]
  onClose: () => void
  onSaved: () => void
}) => {
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [parent, setParent] = useState(warehouses[0]?.stock_location_id ?? "")
  const [saving, setSaving] = useState(false)

  const handleSave = async (): Promise<void> => {
    if (!name.trim() || !code.trim()) {
      toast.error("A name and a code are required")
      return
    }
    if (type === "store" && !parent) {
      toast.error("A store must be supplied by a warehouse")
      return
    }

    setSaving(true)
    try {
      const response = await fetch("/admin/locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim(),
          location_type: type,
          parent_location_id: type === "store" ? parent : undefined,
        }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "Could not create the location")
        return
      }

      toast.success(`${code.trim()} created`)
      onSaved()
    } catch {
      toast.error("Could not create the location")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>
            Add {type === "warehouse" ? "a warehouse" : "a store"}
          </Drawer.Title>
        </Drawer.Header>

        <Drawer.Body className="flex flex-col gap-4 overflow-y-auto">
          <div className="flex flex-col gap-2">
            <Label htmlFor="loc-name">Name</Label>
            <Input
              id="loc-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={
                type === "warehouse" ? "Central Warehouse" : "Store — North"
              }
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="loc-code">Code</Label>
            <Input
              id="loc-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder={type === "warehouse" ? "WH-01" : "ST-01"}
            />
            <Text size="small" className="text-ui-fg-subtle">
              Must be unique. Used on documents and in exports.
            </Text>
          </div>

          {type === "store" && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="loc-parent">Supplied by</Label>
              <select
                id="loc-parent"
                className="bg-ui-bg-field border-ui-border-base txt-compact-small rounded-md border px-3 py-2"
                value={parent}
                onChange={(event) => setParent(event.target.value)}
              >
                <option value="">Select a warehouse</option>
                {warehouses.map((warehouse) => (
                  <option
                    key={warehouse.stock_location_id}
                    value={warehouse.stock_location_id}
                  >
                    {warehouse.name}
                  </option>
                ))}
              </select>
              <Text size="small" className="text-ui-fg-subtle">
                Required. This store&apos;s sales become part of that
                warehouse&apos;s
                demand — a store with no warehouse is invisible to replenishment.
              </Text>
            </div>
          )}

          {type === "warehouse" && (
            <Text size="small" className="text-ui-fg-subtle">
              Address is not captured yet — it lands with Route Planning, which
              is the feature that needs a delivery address.
            </Text>
          )}
        </Drawer.Body>

        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" isLoading={saving} onClick={handleSave}>
            Create
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

export const config = defineRouteConfig({
  label: "Locations",
  icon: Buildings,
})

const LocationsPageGated = () => (
  <ModuleGate resource="location_profile" label="Locations">
    <LocationsPage />
  </ModuleGate>
)

export default LocationsPageGated
