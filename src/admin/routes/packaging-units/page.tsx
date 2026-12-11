import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  Heading,
  IconButton,
  Table,
  Text,
  Toaster,
  Tooltip,
  toast,
} from "@medusajs/ui"
import { CubeSolid, PencilSquare, PlusMini, Trash } from "@medusajs/icons"
import { useCallback, useEffect, useState } from "react"

import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { UnitDrawer, type PackagingUnitRow } from "./unit-drawer"

/**
 * The UoM master (F6.1 S1) — names of the containers goods move in.
 *
 * **"Used by" is not decoration.** It is the only thing that tells somebody
 * whether deleting a unit is safe, and offering delete without it invites a
 * refusal the user could not have predicted. The API refuses either way; the
 * column is what makes the refusal unnecessary.
 *
 * **The preset matters more than it looks.** A first-run empty state offering
 * only "Add a unit" asks the user to invent a taxonomy before they have seen
 * what units are for. Five defaults they can rename or delete gets them to the
 * interesting part — the ladder — immediately.
 */

const PRESET = [
  { code: "BOTTLE", name: "Bottle" },
  { code: "BOX", name: "Box" },
  { code: "CASE", name: "Case" },
  { code: "CARTON", name: "Carton" },
  { code: "PALLET", name: "Pallet" },
]

/**
 * Explains a delete button that will not respond, and stays silent when it
 * will. Wrapping in a span is required: `disabled` suppresses the pointer
 * events a tooltip listens for.
 */
const InUseTooltip = ({
  inUse,
  children,
}: {
  inUse: boolean
  children: React.ReactNode
}) =>
  inUse ? (
    <Tooltip
      content="In use by at least one product's packaging ladder. Remove it there first."
      side="right"
    >
      <span>{children}</span>
    </Tooltip>
  ) : (
    <>{children}</>
  )

const PackagingUnitsPage = () => {
  const [units, setUnits] = useState<PackagingUnitRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editing, setEditing] = useState<PackagingUnitRow | null>(null)
  const [seeding, setSeeding] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch("/admin/packaging-units?limit=500", {
        credentials: "include",
      })
      if (!response.ok) {
        throw new Error("Couldn't load packaging units")
      }
      const body = await response.json()
      setUnits(body.packaging_units ?? [])
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Couldn't load units",
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const seedPreset = async () => {
    setSeeding(true)
    try {
      // Sequential rather than parallel: the codes are unique, and a partial
      // failure part-way through a batch is easier to explain when the order is
      // deterministic.
      for (const unit of PRESET) {
        await fetch("/admin/packaging-units", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...unit, is_active: true }),
        })
      }
      toast.success("Added five starter units")
      await load()
    } finally {
      setSeeding(false)
    }
  }

  const remove = async (unit: PackagingUnitRow) => {
    const response = await fetch(`/admin/packaging-units/${unit.id}`, {
      method: "DELETE",
      credentials: "include",
    })
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      toast.error(body?.error?.message ?? "Couldn't delete the unit")
      return
    }
    toast.success(`${unit.code} deleted`)
    await load()
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Packaging Units</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            The containers you buy and sell in. Sizes are set per product, on
            the product&apos;s packaging ladder.
          </Text>
        </div>
        <PermissionGate resource="packaging_unit" action="create">
          <Button
            size="small"
            variant="secondary"
            onClick={() => {
              setEditing(null)
              setDrawerOpen(true)
            }}
          >
            <PlusMini /> Add unit
          </Button>
        </PermissionGate>
      </div>

      {error && (
        <div className="px-6 py-4">
          <Text className="text-ui-fg-error">{error}</Text>
          <Button size="small" variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}

      {loading && (
        <div className="px-6 py-8">
          <Text className="text-ui-fg-subtle">Loading units…</Text>
        </div>
      )}

      {!loading && !error && units.length === 0 && (
        <div className="flex flex-col items-center gap-y-3 px-6 py-12 text-center">
          <Heading level="h2">No packaging units yet</Heading>
          <Text size="small" className="text-ui-fg-subtle max-w-md">
            Units are the names of the containers you sell in — bottles, cases,
            pallets. How many of one fit in another is set per product.
          </Text>
          <div className="flex gap-x-2">
            <PermissionGate resource="packaging_unit" action="create">
              <Button
                size="small"
                onClick={() => {
                  setEditing(null)
                  setDrawerOpen(true)
                }}
              >
                Add a unit
              </Button>
            </PermissionGate>
            <PermissionGate resource="packaging_unit" action="create">
              <Button
                size="small"
                variant="secondary"
                isLoading={seeding}
                onClick={() => void seedPreset()}
              >
                Start from a preset
              </Button>
            </PermissionGate>
          </div>
        </div>
      )}

      {!loading && units.length > 0 && (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Code</Table.HeaderCell>
              <Table.HeaderCell>Name</Table.HeaderCell>
              <Table.HeaderCell>Status</Table.HeaderCell>
              <Table.HeaderCell>Used by</Table.HeaderCell>
              <Table.HeaderCell />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {units.map((unit) => (
              <Table.Row key={unit.id}>
                <Table.Cell>
                  <Text weight="plus" size="small">
                    {unit.code}
                  </Text>
                </Table.Cell>
                <Table.Cell>{unit.name}</Table.Cell>
                <Table.Cell>
                  <Badge
                    size="2xsmall"
                    color={unit.is_active ? "green" : "grey"}
                  >
                    {unit.is_active ? "Active" : "Inactive"}
                  </Badge>
                </Table.Cell>
                <Table.Cell>
                  <Text size="small" className="text-ui-fg-subtle">
                    {unit.ladder_count === 0
                      ? "—"
                      : `${unit.ladder_count} ${
                          unit.ladder_count === 1 ? "product" : "products"
                        }`}
                  </Text>
                </Table.Cell>
                <Table.Cell>
                  <div className="flex justify-end gap-x-1">
                    <PermissionGate resource="packaging_unit" action="update">
                      <IconButton
                        size="small"
                        variant="transparent"
                        onClick={() => {
                          setEditing(unit)
                          setDrawerOpen(true)
                        }}
                      >
                        <PencilSquare />
                      </IconButton>
                    </PermissionGate>
                    <PermissionGate resource="packaging_unit" action="delete">
                      {/*
                        Disabled rather than hidden: the reason is knowable, so
                        say it. The tooltip is conditional because a disabled
                        button and a working one need different answers — a
                        blanket "cannot delete" would contradict itself on every
                        unit that deletes perfectly well.

                        The <span> exists because a disabled button emits no
                        pointer events, so the tooltip would never be triggered
                        by the button itself.
                      */}
                      <InUseTooltip inUse={(unit.ladder_count ?? 0) > 0}>
                        <IconButton
                          size="small"
                          variant="transparent"
                          disabled={(unit.ladder_count ?? 0) > 0}
                          onClick={() => void remove(unit)}
                        >
                          <Trash />
                        </IconButton>
                      </InUseTooltip>
                    </PermissionGate>
                  </div>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}

      <UnitDrawer
        open={drawerOpen}
        unit={editing}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => void load()}
      />
      <Toaster />
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Packaging Units",
  icon: CubeSolid,
})

const PackagingUnitsPageGated = () => (
  <ModuleGate resource="packaging_unit" label="Packaging Units">
    <PackagingUnitsPage />
  </ModuleGate>
)

export default PackagingUnitsPageGated
