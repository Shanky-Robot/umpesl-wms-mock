import {
  Badge,
  Button,
  Container,
  Heading,
  IconButton,
  Input,
  Label,
  Table,
  Text,
  Toaster,
  toast,
} from "@medusajs/ui"
import { ArrowLeft, ArrowPath, Trash } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useParams } from "react-router-dom"

import { PermissionGate } from "../../../components/permission-gate"

/**
 * Location detail — profile, served stores, stock, and who may act here
 * (F5.1 J1/J2, S-03 and S-34).
 *
 * **The Users tab is the one that unblocks a shipped guarantee.** Store scoping
 * (F4.1 SC-1) is enforced by Cerbos against `UserLocation` rows, and until now
 * those could only be written by a database insert — so the control existed and
 * had never been exercised by a real person.
 */

interface LocationDetail {
  id: string
  stock_location_id: string
  location_type: "warehouse" | "store"
  code: string
  parent_location_id: string | null
  is_active: boolean
  stock_location?: { name?: string } | null
}

interface StockLevel {
  inventory_item_id: string
  stocked_quantity: number
  reserved_quantity: number
  incoming_quantity: number
}

interface Assignment {
  id: string
  user_id: string
  stock_location_id: string
  is_default: boolean
}

type Tab = "profile" | "stores" | "stock" | "users"

const LocationDetailPage = () => {
  const { id } = useParams()

  const [location, setLocation] = useState<LocationDetail | null>(null)
  const [siblings, setSiblings] = useState<LocationDetail[]>([])
  const [levels, setLevels] = useState<StockLevel[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [items, setItems] = useState<{ id: string; sku: string | null }[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>("profile")
  const [newUserId, setNewUserId] = useState("")
  const [busy, setBusy] = useState(false)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const [detailRes, allRes, levelRes, assignRes, itemRes] = await Promise.all([
        fetch(`/admin/locations/${id}`, { credentials: "include" }),
        fetch("/admin/locations?limit=200", { credentials: "include" }),
        fetch(`/admin/stock-levels?location_id=${id}&limit=500`, {
          credentials: "include",
        }),
        fetch(`/admin/user-locations?stock_location_id=${id}`, {
          credentials: "include",
        }),
        fetch("/admin/inventory-items?limit=1000", { credentials: "include" }),
      ])

      if (!detailRes.ok) {
        setLocation(null)
        return
      }

      const detail = await detailRes.json()
      setLocation(detail.location)

      if (allRes.ok) {
        const all = await allRes.json()
        setSiblings(all.locations ?? [])
      }
      // Stock and assignments are supporting detail — a failure there should
      // not blank the page.
      if (levelRes.ok) {
        setLevels((await levelRes.json()).stock_levels ?? [])
      }
      if (assignRes.ok) {
        setAssignments((await assignRes.json()).user_locations ?? [])
      }
      if (itemRes.ok) {
        setItems((await itemRes.json()).inventory_items ?? [])
      }
    } catch {
      setLocation(null)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  const servedStores = useMemo(
    () => siblings.filter((s) => s.parent_location_id === id),
    [siblings, id]
  )

  const skuById = useMemo(
    () => new Map(items.map((i) => [i.id, i.sku ?? i.id])),
    [items]
  )

  const assignUser = async (): Promise<void> => {
    if (!newUserId.trim()) {
      toast.error("Enter a user id")
      return
    }
    setBusy(true)
    try {
      const response = await fetch("/admin/user-locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          user_id: newUserId.trim(),
          stock_location_id: id,
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "Could not assign the user")
        return
      }
      toast.success("User assigned")
      setNewUserId("")
      await fetchAll()
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (userId: string): Promise<void> => {
    setBusy(true)
    try {
      await fetch(
        `/admin/user-locations?user_id=${encodeURIComponent(userId)}&stock_location_id=${id}`,
        { method: "DELETE", credentials: "include" }
      )
      toast.success("Access revoked")
      await fetchAll()
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <Container className="flex items-center justify-center py-20">
        <Text>Loading…</Text>
      </Container>
    )
  }

  if (!location) {
    return (
      <Container className="flex flex-col items-center gap-3 py-20">
        <Text>Location not found</Text>
        <Link to="/locations" className="text-ui-fg-interactive hover:underline">
          Back to locations
        </Link>
      </Container>
    )
  }

  const isWarehouse = location.location_type === "warehouse"
  const tabs: Tab[] = isWarehouse
    ? ["profile", "stores", "stock", "users"]
    : ["profile", "stock", "users"]

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-3">
          <Link to="/locations">
            <IconButton variant="transparent">
              <ArrowLeft />
            </IconButton>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Heading level="h1">
                {location.stock_location?.name ?? location.code}
              </Heading>
              <Badge color={isWarehouse ? "blue" : "grey"}>
                {location.location_type}
              </Badge>
              {!location.is_active && <Badge color="red">inactive</Badge>}
            </div>
            <Text className="text-ui-fg-subtle">{location.code}</Text>
          </div>
        </div>
        <IconButton variant="transparent" onClick={fetchAll}>
          <ArrowPath />
        </IconButton>
      </div>

      <div className="flex gap-1 px-6 py-2">
        {tabs.map((name) => (
          <Button
            key={name}
            variant={tab === name ? "secondary" : "transparent"}
            size="small"
            onClick={() => setTab(name)}
          >
            {name === "stores"
              ? "Served stores"
              : name === "users"
                ? "Who may act here"
                : name[0].toUpperCase() + name.slice(1)}
          </Button>
        ))}
      </div>

      {tab === "profile" && (
        <div className="grid gap-6 px-6 py-6 md:grid-cols-3">
          <Field label="Code" value={location.code} />
          <Field label="Type" value={location.location_type} />
          <Field
            label="Status"
            value={location.is_active ? "Active" : "Inactive"}
          />
          {!isWarehouse && (
            <Field
              label="Supplied by"
              value={
                siblings.find(
                  (s) => s.stock_location_id === location.parent_location_id
                )?.code ?? "— not assigned"
              }
            />
          )}
          <Field label="Stock location id" value={location.stock_location_id} />
        </div>
      )}

      {tab === "stores" && (
        <div className="px-6 py-6">
          <Heading level="h2" className="mb-3">
            Served stores
          </Heading>
          <Text className="text-ui-fg-subtle mb-4" size="small">
            This warehouse&apos;s demand is the sum of these stores&apos;
            consumption. A
            store missing from here contributes nothing to what gets ordered.
          </Text>
          {servedStores.length === 0 ? (
            <Text className="text-ui-fg-error">
              No stores assigned — replenishment for this warehouse will see no
              demand at all.
            </Text>
          ) : (
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>Code</Table.HeaderCell>
                  <Table.HeaderCell>Name</Table.HeaderCell>
                  <Table.HeaderCell>Status</Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {servedStores.map((store) => (
                  <Table.Row key={store.stock_location_id}>
                    <Table.Cell>
                      <Link
                        to={`/locations/${store.stock_location_id}`}
                        className="text-ui-fg-interactive hover:underline"
                      >
                        {store.code}
                      </Link>
                    </Table.Cell>
                    <Table.Cell>
                      {store.stock_location?.name ?? store.code}
                    </Table.Cell>
                    <Table.Cell>
                      <Badge color={store.is_active ? "green" : "grey"}>
                        {store.is_active ? "active" : "inactive"}
                      </Badge>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          )}
        </div>
      )}

      {tab === "stock" && (
        <div className="px-6 py-6">
          <Heading level="h2" className="mb-4">
            Stock on hand
          </Heading>
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Item</Table.HeaderCell>
                <Table.HeaderCell className="text-right">On hand</Table.HeaderCell>
                <Table.HeaderCell className="text-right">Reserved</Table.HeaderCell>
                <Table.HeaderCell className="text-right">Incoming</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {levels.map((level) => (
                <Table.Row key={level.inventory_item_id}>
                  <Table.Cell>
                    {skuById.get(level.inventory_item_id) ??
                      level.inventory_item_id}
                  </Table.Cell>
                  <Table.Cell className="text-right tabular-nums">
                    {level.stocked_quantity}
                  </Table.Cell>
                  <Table.Cell className="text-right tabular-nums">
                    {level.reserved_quantity}
                  </Table.Cell>
                  <Table.Cell className="text-right tabular-nums">
                    {level.incoming_quantity}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>
      )}

      {tab === "users" && (
        <div className="px-6 py-6">
          <Heading level="h2" className="mb-3">
            Who may act here
          </Heading>
          <Text className="text-ui-fg-subtle mb-4" size="small">
            Assignment is what makes location scoping work. A user with no
            assignment sees nothing location-scoped — the safe default, but it
            means this list is part of go-live, not an afterthought.
          </Text>

          <PermissionGate resource="location_profile" action="update">
            <div className="mb-4 flex items-end gap-2">
              <div className="flex flex-1 flex-col gap-2">
                <Label htmlFor="assign-user">User id</Label>
                <Input
                  id="assign-user"
                  value={newUserId}
                  onChange={(event) => setNewUserId(event.target.value)}
                  placeholder="user_01ABC…"
                />
              </div>
              <Button variant="primary" disabled={busy} onClick={assignUser}>
                Assign
              </Button>
            </div>
          </PermissionGate>

          {assignments.length === 0 ? (
            <Text className="text-ui-fg-subtle">
              Nobody is assigned to this location yet.
            </Text>
          ) : (
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>User</Table.HeaderCell>
                  <Table.HeaderCell>Default</Table.HeaderCell>
                  <Table.HeaderCell />
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {assignments.map((assignment) => (
                  <Table.Row key={assignment.id}>
                    <Table.Cell>{assignment.user_id}</Table.Cell>
                    <Table.Cell>
                      {assignment.is_default ? (
                        <Badge color="blue">default</Badge>
                      ) : (
                        <Text className="text-ui-fg-muted">—</Text>
                      )}
                    </Table.Cell>
                    <Table.Cell className="text-right">
                      <PermissionGate resource="location_profile" action="update">
                        <IconButton
                          variant="transparent"
                          disabled={busy}
                          onClick={() => revoke(assignment.user_id)}
                        >
                          <Trash />
                        </IconButton>
                      </PermissionGate>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          )}
        </div>
      )}
    </Container>
  )
}

const Field = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-col gap-1">
    <Text size="small" className="text-ui-fg-subtle">
      {label}
    </Text>
    <Text>{value}</Text>
  </div>
)

export default LocationDetailPage
