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
import { ArrowPath, HandTruck } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { unwrapRow } from "../../lib/unwrap-row"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { SecureField } from "../../components/secure-field"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * Vendor receipts — goods arriving from a vendor into a warehouse
 * (F5.1 J11, S-25/S-26).
 *
 * **Naming note.** The FRD calls this screen "Purchase Receipts"; the spec
 * settled the data model onto `purchase_order_delivery` rather than adding a
 * second table for the same event (spec §0.2). The screen keeps the FRD's
 * vocabulary, the record is a delivery. Called out here so nobody re-litigates
 * it in review.
 *
 * **Why this screen is urgent rather than merely missing.** Every receipt
 * produces a `vendor_lead_time_observation`, and σ_L — the spread the entire
 * safety-stock calculation rests on — can only be measured by watching orders
 * arrive. A delivery recorded outside the system is a measurement lost
 * permanently; it cannot be back-filled.
 */

interface OpenLine {
  purchase_order_id: string
  po_number: string
  line_item_id: string
  description: string
  inventory_item_id: string | null
  quantity_ordered: number
  quantity_received: number
  outstanding: number
  vendor_id: string
  expected_delivery_date: string | null
  location_id: string | null
}

const columnHelper = createDataTableColumnHelper<OpenLine>()

const filterDefinitions: FilterDefinition[] = [
  { field: "po_number", label: "PO", type: "text", placeholder: "Filter by PO…" },
  { field: "description", label: "Item", type: "text" },
]

const formatDate = (value: string | null): string =>
  value ? new Date(value).toLocaleDateString() : "—"

const PurchaseReceiptsPage = () => {
  const [lines, setLines] = useState<OpenLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [receiving, setReceiving] = useState<OpenLine | null>(null)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })

  /**
   * Load every PO line still owing stock.
   *
   * Only `submitted`, `approved`, `in_progress` and `partially_delivered`
   * orders: a draft has not been placed with anyone, so nothing can arrive
   * against it.
   */
  const fetchOpen = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch("/admin/purchase-orders?limit=200", {
        credentials: "include",
      })
      if (!response.ok) {
        throw new Error("Could not load purchase orders")
      }
      const data = await response.json()

      const receivable = (data.purchase_orders ?? []).filter(
        (po: { status: string }) =>
          ["submitted", "approved", "in_progress", "partially_delivered"].includes(
            po.status
          )
      )

      const collected: OpenLine[] = []
      for (const po of receivable) {
        const detail = await fetch(`/admin/purchase-orders/${po.id}`, {
          credentials: "include",
        })
        if (!detail.ok) continue
        const full = await detail.json()

        for (const line of full.purchase_order?.line_items ?? []) {
          const outstanding =
            Number(line.quantity_ordered) - Number(line.quantity_received ?? 0)
          if (outstanding <= 0) continue

          collected.push({
            purchase_order_id: po.id,
            po_number: po.po_number,
            line_item_id: line.id,
            description: line.description,
            inventory_item_id: line.inventory_item_id ?? line.part_id ?? null,
            quantity_ordered: Number(line.quantity_ordered),
            quantity_received: Number(line.quantity_received ?? 0),
            outstanding,
            vendor_id: po.vendor_id,
            expected_delivery_date: po.expected_delivery_date ?? null,
            location_id: po.location_id ?? null,
          })
        }
      }

      setLines(collected)
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load purchase orders"
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchOpen()
  }, [fetchOpen])

  const columns = useMemo(
    () => [
      columnHelper.accessor("po_number", {
        header: "PO",
        enableSorting: true,
        sortLabel: "PO",
      }),
      columnHelper.accessor("description", {
        header: "Item",
        enableSorting: true,
        sortLabel: "Item",
      }),
      columnHelper.accessor("quantity_ordered", {
        header: "Ordered",
        cell: ({ getValue }) => (
          <Text className="tabular-nums">{getValue()}</Text>
        ),
      }),
      columnHelper.accessor("quantity_received", {
        header: "Received",
        cell: ({ getValue }) => (
          <Text className="tabular-nums">{getValue()}</Text>
        ),
      }),
      columnHelper.accessor("outstanding", {
        header: "Outstanding",
        enableSorting: true,
        sortLabel: "Outstanding",
        cell: ({ getValue }) => (
          <Text className="font-medium tabular-nums">{getValue()}</Text>
        ),
      }),
      columnHelper.accessor("expected_delivery_date", {
        header: "Expected",
        enableSorting: true,
        sortLabel: "Expected",
        cell: ({ getValue }) => {
          const value = getValue()
          const overdue = value && new Date(value) < new Date()
          return (
            <Text className={overdue ? "text-ui-fg-error" : ""}>
              {formatDate(value)}
            </Text>
          )
        },
      }),
      columnHelper.accessor("location_id", {
        header: "Ledger",
        cell: ({ row }) =>
          row.original.location_id && row.original.inventory_item_id ? (
            <Badge color="green">will post</Badge>
          ) : (
            // Recorded, but the warehouse position will not move — the PO
            // predates F5.1 and carries no destination or inventory item.
            <Badge color="orange">no destination</Badge>
          ),
      }),
    ],
    []
  )

  const processed = useMemo(
    () =>
      applyTableFilters(lines, {
        search,
        searchFields: ["po_number", "description"],
        filtering,
        sorting,
      }),
    [lines, search, filtering, sorting]
  )

  const table = useDataTable({
    data: processed,
    columns,
    getRowId: (row) => row.line_item_id,
    // `data` holds the full result set, so the table paginates it
    // itself and derives the total from it.
    manualPagination: false,
    isLoading: loading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => setReceiving(unwrapRow(row)),
  })

  const overdue = lines.filter(
    (line) =>
      line.expected_delivery_date &&
      new Date(line.expected_delivery_date) < new Date()
  ).length

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Vendor Receipts</Heading>
          <Text className="text-ui-fg-subtle">
            {lines.length === 0
              ? "Nothing outstanding from vendors"
              : `${lines.length} line${lines.length === 1 ? "" : "s"} awaiting delivery` +
                (overdue > 0 ? ` · ${overdue} past its expected date` : "")}
          </Text>
        </div>
        <IconButton variant="transparent" onClick={fetchOpen}>
          <ArrowPath />
        </IconButton>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-3 px-6 py-8">
          <Text className="text-ui-fg-error">{error}</Text>
          <Button variant="secondary" onClick={fetchOpen}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="po_number"
            searchPlaceholder="Search open orders…"
            savedViewsKey="purchase-receipts-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}

      {receiving && (
        <ReceiveDrawer
          line={receiving}
          onClose={() => setReceiving(null)}
          onSaved={() => {
            setReceiving(null)
            fetchOpen()
          }}
        />
      )}
    </Container>
  )
}

/**
 * Record what actually arrived (S-26).
 *
 * Rejection is separated from receipt deliberately: rejected goods are
 * physically present and not sellable, so only `delivered − rejected` posts to
 * the ledger. Counting them would give the warehouse cover it does not have.
 */
const ReceiveDrawer = ({
  line,
  onClose,
  onSaved,
}: {
  line: OpenLine
  onClose: () => void
  onSaved: () => void
}) => {
  const [delivered, setDelivered] = useState(String(line.outstanding))
  const [rejected, setRejected] = useState("0")
  const [rejectionReason, setRejectionReason] = useState("")
  const [batchNo, setBatchNo] = useState("")
  const [expiry, setExpiry] = useState("")
  const [unitCost, setUnitCost] = useState("")
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)

  const rejectedQty = Number(rejected) || 0
  const deliveredQty = Number(delivered) || 0
  const sellable = deliveredQty - rejectedQty
  const needsReason = rejectedQty > 0 && !rejectionReason.trim()

  const handleReceive = async (): Promise<void> => {
    if (deliveredQty <= 0) {
      toast.error("Enter the quantity that arrived")
      return
    }
    if (rejectedQty > deliveredQty) {
      toast.error("You cannot reject more than arrived")
      return
    }
    if (needsReason) {
      toast.error("A reason is required when any quantity is rejected")
      return
    }

    setSaving(true)
    try {
      const response = await fetch(
        `/admin/purchase-orders/${line.purchase_order_id}/deliveries`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            line_item_id: line.line_item_id,
            delivery_date: new Date().toISOString(),
            quantity_delivered: deliveredQty,
            quantity_rejected: rejectedQty,
            rejection_reason: rejectionReason.trim() || undefined,
            batch_no: batchNo.trim() || undefined,
            expiry_date: expiry
              ? new Date(`${expiry}T00:00:00.000Z`).toISOString()
              : undefined,
            unit_cost: unitCost ? Number(unitCost) : undefined,
            notes: note.trim() || undefined,
          }),
        }
      )

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "The receipt was refused")
        return
      }

      toast.success(
        sellable > 0
          ? `${sellable} received into stock`
          : "Receipt recorded — nothing sellable arrived"
      )
      onSaved()
    } catch {
      toast.error("Could not record the receipt")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>
            Receive — {line.po_number}
          </Drawer.Title>
        </Drawer.Header>

        <Drawer.Body className="flex flex-col gap-4 overflow-y-auto">
          <div className="border-ui-border-base rounded-lg border p-3">
            <Text className="font-medium">{line.description}</Text>
            <Text size="small" className="text-ui-fg-subtle">
              Ordered {line.quantity_ordered} · received{" "}
              {line.quantity_received} · outstanding {line.outstanding}
            </Text>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="rcv-qty">Quantity arrived</Label>
              <Input
                id="rcv-qty"
                type="number"
                min={1}
                value={delivered}
                onChange={(event) => setDelivered(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="rcv-rej">Of which rejected</Label>
              <Input
                id="rcv-rej"
                type="number"
                min={0}
                value={rejected}
                onChange={(event) => setRejected(event.target.value)}
              />
            </div>
          </div>

          {rejectedQty > 0 && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="rcv-reason">Rejection reason</Label>
              <Input
                id="rcv-reason"
                className={needsReason ? "border-ui-border-error" : ""}
                placeholder="Required — what was wrong?"
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
              />
            </div>
          )}

          <div className="bg-ui-bg-subtle rounded-lg p-3">
            <Text size="small">
              <strong>{Math.max(0, sellable)}</strong> will post to the warehouse
              ledger.
              {rejectedQty > 0 &&
                ` The ${rejectedQty} rejected are present but not sellable, so they never enter stock.`}
            </Text>
            {(!line.location_id || !line.inventory_item_id) && (
              <Text size="small" className="text-ui-fg-error mt-1">
                This order has no destination warehouse or inventory item, so the
                receipt will be recorded but stock will not move. Edit the order
                to fix it.
              </Text>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="rcv-batch">Batch</Label>
              <Input
                id="rcv-batch"
                value={batchNo}
                onChange={(event) => setBatchNo(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="rcv-expiry">Expiry</Label>
              <Input
                id="rcv-expiry"
                type="date"
                value={expiry}
                onChange={(event) => setExpiry(event.target.value)}
              />
            </div>
            <Text size="small" className="text-ui-fg-subtle col-span-2">
              Expiry makes the shelf-life cap real rather than estimated from the
              item&apos;s nominal shelf life.
            </Text>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rcv-cost">Unit cost</Label>
            <SecureField
              module="vendor_item"
              field="unit_price"
              value={unitCost}
              render={(_value, { canEdit }) => (
                <Input
                  id="rcv-cost"
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={unitCost}
                  onChange={(event) => setUnitCost(event.target.value)}
                />
              )}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rcv-note">Notes</Label>
            <Input
              id="rcv-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </Drawer.Body>

        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <PermissionGate resource="purchase_order" action="receive_delivery">
            <Button variant="primary" isLoading={saving} onClick={handleReceive}>
              Record Receipt
            </Button>
          </PermissionGate>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

export const config = defineRouteConfig({
  label: "Vendor Receipts",
  icon: HandTruck,
})

const PurchaseReceiptsPageGated = () => (
  <ModuleGate resource="purchase_order" label="Vendor Receipts">
    <PurchaseReceiptsPage />
  </ModuleGate>
)

export default PurchaseReceiptsPageGated
