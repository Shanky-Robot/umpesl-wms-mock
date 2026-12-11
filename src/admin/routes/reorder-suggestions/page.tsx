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
import { ArrowPath, Bolt } from "@medusajs/icons"
import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"

import { applyTableFilters } from "../../lib/apply-table-filters"
import { unwrapRow } from "../../lib/unwrap-row"
import { ModuleGate, PermissionGate } from "../../components/permission-gate"
import { Quantity } from "../../components/quantity"
import { usePackagingLadders } from "../../hooks/use-packaging-ladders"
import { useDistributionLookups } from "../../hooks/use-distribution-lookups"
import type { FilterDefinition } from "../../types/data-grid.types"

/**
 * Reorder suggestions — the replenishment worklist (F4.1 FR-25…FR-30).
 *
 * **Every term behind a verdict is available, not just the verdict.** A buyer
 * will not act on a number they cannot interrogate (FR-28), so the row opens a
 * drawer showing the whole derivation — available, on order, safety stock,
 * consumption rate, lead time, days of cover — and which rule decided it.
 *
 * **Nothing here orders anything.** "Create draft PO" pre-fills the existing
 * purchase-order flow and leaves the result in `draft`. Closing that loop is PO
 * Automation proper, and should not be trusted before the data underneath has
 * been proven in use (FR-30).
 */

/**
 * One row as a completed replenishment run recorded it.
 *
 * These are READ BACK, not recomputed. F4.1's engine evaluated on every request,
 * so the same rule gave different answers hour to hour as stock moved — and a
 * buyer asked to justify last Tuesday's order had nothing to point at.
 */
interface Suggestion {
  id: string
  run_id: string
  inventory_item_id: string
  location_id: string

  // Position, kept in parts so "why is it 40 when 300 are on the shelf?" has an
  // answer on the row itself.
  on_hand: number
  reserved: number
  on_order: number
  committed: number
  inventory_position: number

  consumption_rate_per_day: number
  demand_stddev_per_day: number
  demand_source: string
  sample_days: number

  lead_time_days: number
  review_period_days: number
  protection_period_days: number
  safety_stock: number
  reorder_point: number
  cycle_cover_days: number
  /** `S` — the computed target. `reorder_rule.max_quantity` only caps it. */
  order_up_to: number

  suggested_quantity: number | null
  should_order: boolean

  projected_depletion_date: string | null
  latest_safe_order_date: string | null
  recommended_order_date: string | null
  is_overdue: boolean
  days_overdue: number
  /** Set once an order has been raised against this suggestion. */
  purchase_order_id: string | null

  vendor_id: string | null
  /** Which rung of the ladder chose the vendor. */
  vendor_deciding_step: string | null
  unit_price: number | null

  /** Ordered before/after/why per constraint step. */
  constraint_trail: { step: string; before: number; after: number; why: string }[]
  exception_codes: string[]
  decision_basis: Record<string, unknown>

  status:
    | "ok"
    | "exception"
    | "insufficient_history"
    | "no_demand"
    | "no_vendor"
    | "not_required"
  created_at: string
  /**
   * Where the response to this suggestion has got to.
   *
   * Derived server-side from the linked order, so the row reports its actual
   * stage rather than assuming any order is still a draft.
   */
  fulfilment: {
    state:
      | "unordered"
      | "draft"
      | "awaiting_approval"
      | "awaiting_receipt"
      | "partial"
    label: string
    purchase_order_id: string | null
    po_number: string | null
    expected_delivery_date: string | null
    quantity_ordered: number | null
    quantity_received: number | null
    is_late: boolean
    days_late: number
    /** A person has looked at the shortfall and chosen to live with it. */
    late_accepted: boolean
  }
}

interface SuggestionsResponse {
  suggestions: Suggestion[]
  count: number
}

/**
 * Colour carries meaning here: the two "cannot decide" statuses are amber
 * because they are work for someone, while `no_demand` is a settled answer.
 */
const statusMeta: Record<
  Suggestion["status"],
  { color: "green" | "orange" | "grey" | "red"; label: string; hint: string }
> = {
  ok: { color: "green", label: "evaluated", hint: "Evaluated normally" },
  insufficient_history: {
    color: "orange",
    label: "no history",
    hint: "No movements in the averaging window — a data gap to chase, NOT an assumption of zero demand",
  },
  no_demand: {
    color: "grey",
    label: "no demand",
    hint: "A full window of history showing genuinely zero consumption — a reason to consider delisting",
  },
  no_vendor: {
    color: "red",
    label: "no vendor",
    hint: "No active vendor mapping, so nothing can be sourced",
  },
  exception: {
    color: "red",
    label: "needs a decision",
    hint: "Rounding or the supplier's minimum pushed the quantity past a cap. The engine records both figures and refuses to choose — a person must",
  },
  not_required: {
    color: "grey",
    label: "not due",
    hint: "Evaluated and above its reorder point. Shown so the absence of an order is explained rather than silent",
  },
}

const round = (value: number | null, digits = 1): string =>
  value == null ? "—" : value.toFixed(digits)

/** Dates arrive as ISO strings from the persisted row. */
const formatDate = (value: string | null): string =>
  value ? new Date(value).toLocaleDateString() : "—"

/**
 * How urgent each stage looks.
 *
 * Orange while somebody here still has to act — a draft to submit, an approval
 * to give. Grey once it is with the vendor: nothing on this screen moves it
 * along, so colouring it would be noise. Late orders override to red.
 */
const FULFILMENT_TONE: Record<string, "orange" | "grey" | "blue"> = {
  draft: "orange",
  awaiting_approval: "orange",
  awaiting_receipt: "grey",
  partial: "blue",
}

const columnHelper = createDataTableColumnHelper<Suggestion & { item: string }>()

const filterDefinitions: FilterDefinition[] = [
  {
    field: "status",
    label: "Status",
    type: "select",
    options: [
      { label: "Evaluated", value: "ok" },
      { label: "No history", value: "insufficient_history" },
      { label: "No demand", value: "no_demand" },
      { label: "No vendor", value: "no_vendor" },
    ],
  },
  { field: "days_of_cover", label: "Days of cover", type: "number" },
  { field: "lead_time_days", label: "Lead time", type: "number" },
]

const ReorderSuggestionsPage = () => {
  const navigate = useNavigate()
  const { warehouses, itemName, loading: lookupsLoading } =
    useDistributionLookups()

  const [locationId, setLocationId] = useState("")
  const [includeSkipped, setIncludeSkipped] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Suggestion | null>(null)

  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null)
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: 20,
  })

  // Suggestions are warehouse-scoped: a store short of stock raises an indent,
  // not a purchase order, so there is nothing to show for one.
  useEffect(() => {
    if (!locationId && warehouses.length) {
      setLocationId(warehouses[0].stock_location_id)
    }
  }, [warehouses, locationId])

  const fetchSuggestions = async (): Promise<void> => {
    if (!locationId) {
      return
    }
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ location_id: locationId })
      if (includeSkipped) {
        params.append("include_skipped", "true")
      }

      const response = await fetch(`/admin/reorder-suggestions?${params}`, {
        credentials: "include",
      })
      if (!response.ok) {
        throw new Error("Could not evaluate reorder rules")
      }

      const data: SuggestionsResponse = await response.json()
      setSuggestions(data.suggestions)
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not evaluate reorder rules"
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSuggestions()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId, includeSkipped])

  // Fetched for every visible row in one call, so the Order column can read in
  // packs rather than bare base units.
  const ladders = usePackagingLadders(
    useMemo(
      () => suggestions.map((suggestion) => suggestion.inventory_item_id),
      [suggestions]
    )
  )

  const columns = useMemo(
    () => [
      columnHelper.accessor("item", {
        header: "Item",
        enableSorting: true,
        sortLabel: "Item",
        size: 240,
        cell: ({ row, getValue }) => {
          /*
           * Dimmed once a draft covers this item.
           *
           * The DataTable exposes no per-row class, so the treatment goes on
           * the column carrying the identity. A badge two columns away is easy
           * to miss when scanning a list for what still needs doing; the item
           * name is where the eye lands first.
           */
          const draftId = row.original.purchase_order_id
          if (!draftId) {
            return <Text>{getValue()}</Text>
          }
          return (
            <div className="flex items-center gap-2">
              <Text className="text-ui-fg-muted">{getValue()}</Text>
              <Link
                to={`/purchase-orders/${draftId}`}
                onClick={(event) => event.stopPropagation()}
                className="text-ui-fg-interactive txt-small hover:underline"
              >
                {/* "submit" only while there is something to submit; once the
                    order is with the vendor the link just opens it. */}
                {row.original.fulfilment?.state === "draft"
                  ? "review & submit"
                  : "view order"}
              </Link>
            </div>
          )
        },
      }),
      columnHelper.accessor("status", {
        header: "Status",
        enableSorting: true,
        sortLabel: "Status",
        // "Insufficient history" wraps to three lines at the default width,
        // which makes every row in the table taller than it needs to be.
        size: 170,
        cell: ({ row }) => {
          const meta = statusMeta[row.original.status]
          /*
           * An order already raised takes precedence over the trigger state.
           *
           * A DRAFT order does not reduce the position — a draft is not a
           * commitment to a vendor — so the engine keeps suggesting, and
           * correctly so. But a buyer who has just acted needs to see that
           * they did; without this the row looked identical before and after,
           * as though the click had done nothing.
           */
          /*
           * The order's actual stage, not a fixed "Draft raised".
           *
           * This hardcoded "Draft raised" for any linked order, so submitting
           * and then approving a purchase order changed nothing on screen —
           * the row went on claiming a draft was sitting there. The server now
           * derives the stage from the order; this renders it.
           *
           * Badge only, one line like every other status: stacking a link
           * under it made this the tallest cell and pushed every row's height
           * up. The link lives on the item name instead.
           */
          const fulfilment = row.original.fulfilment
          if (fulfilment && fulfilment.state !== "unordered") {
            return (
              <Badge
                color={
                  fulfilment.is_late ? "red" : FULFILMENT_TONE[fulfilment.state]
                }
              >
                {fulfilment.is_late ? "Needs a decision" : fulfilment.label}
              </Badge>
            )
          }
          return <Badge color={meta.color}>{meta.label}</Badge>
        },
      }),
      // Position, not on-hand. On-hand alone is the number that makes an
      // engine order twice: goods already on their way have not arrived, but
      // they will.
      columnHelper.accessor("inventory_position", {
        header: "Position",
        enableSorting: true,
        sortLabel: "Position",
        cell: ({ getValue }) => (
          <Text className="tabular-nums">{String(getValue())}</Text>
        ),
      }),
      columnHelper.accessor("reorder_point", {
        header: "Reorder at",
        enableSorting: true,
        sortLabel: "Reorder at",
        cell: ({ getValue }) => (
          <Text className="tabular-nums">{String(getValue())}</Text>
        ),
      }),
      columnHelper.accessor("on_order", {
        header: "On order",
        enableSorting: true,
        sortLabel: "On order",
        cell: ({ getValue }) => <Text className="tabular-nums">{getValue()}</Text>,
      }),
      columnHelper.accessor("consumption_rate_per_day", {
        header: "Rate / day",
        enableSorting: true,
        sortLabel: "Rate / day",
        cell: ({ getValue }) => (
          <Text className="tabular-nums">{round(getValue())}</Text>
        ),
      }),
      columnHelper.accessor("lead_time_days", {
        header: "Lead time",
        enableSorting: true,
        sortLabel: "Lead time",
        cell: ({ getValue }) => (
          <Text className="tabular-nums">
            {getValue() == null ? "—" : `${getValue()}d`}
          </Text>
        ),
      }),
      // When it must be ordered, rather than how long the stock lasts. Cover
      // says how much time there is; this says when the time runs out — and an
      // overdue line is the only thing on this screen that is already a problem.
      columnHelper.accessor("recommended_order_date", {
        header: "Order by",
        enableSorting: true,
        sortLabel: "Order by",
        size: 150,
        cell: ({ row }) => {
          const date = row.original.recommended_order_date
          if (!date) {
            return <Text className="text-ui-fg-muted">—</Text>
          }
          return (
            <Text
              className={
                row.original.is_overdue ? "text-ui-fg-error font-medium" : ""
              }
            >
              {new Date(date).toLocaleDateString()}
              {row.original.is_overdue && ` (${row.original.days_overdue}d late)`}
            </Text>
          )
        },
      }),
      columnHelper.accessor("suggested_quantity", {
        header: "Order",
        enableSorting: true,
        sortLabel: "Order",
        // Now carries a pack breakdown — "384 packets · 16 cases" — rather than
        // a bare number, so it needs room the original never did.
        size: 210,
        cell: ({ row }) =>
          row.original.should_order ? (
            <div className="flex flex-col">
              {/* In packs, because that is what gets ordered and received. A
                  bare 384 does not say sixteen cases, and sixteen cases is the
                  number the buyer repeats to the supplier. */}
              <Text className="font-medium tabular-nums">
                <Quantity
                  baseQuantity={Number(row.original.suggested_quantity ?? 0)}
                  rungs={ladders[row.original.inventory_item_id]}
                />
                {/* Any constraint that moved the number, not just the MOQ. The
                    full before/after trail is in the drawer. */}
                {row.original.constraint_trail.some(
                  (step) => step.after !== step.before
                ) && <span className="text-ui-fg-subtle"> *</span>}
              </Text>
            </div>
          ) : (
            <Text className="text-ui-fg-muted">—</Text>
          ),
      }),
    ],
    [ladders]
  )

  const rows = useMemo(
    () =>
      suggestions.map((suggestion) => ({
        ...suggestion,
        item: itemName(suggestion.inventory_item_id),
      })),
    [suggestions, itemName]
  )

  const processed = useMemo(
    () =>
      applyTableFilters(rows, {
        search,
        searchFields: ["item", "status"],
        filtering,
        sorting,
      }),
    [rows, search, filtering, sorting]
  )

  const table = useDataTable({
    data: processed,
    columns,
    getRowId: (row) => row.inventory_item_id,
    rowCount: processed.length,
    isLoading: loading || lookupsLoading,
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_event, row) => setSelected(unwrapRow(row)),
  })

  const actionable = rows.filter((row) => row.should_order).length

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Reorder Suggestions</Heading>
          <Text className="text-ui-fg-subtle">
            {actionable > 0
              ? `${actionable} item${actionable === 1 ? "" : "s"} predicted to run out within its lead time`
              : "Nothing needs ordering right now"}
          </Text>
        </div>
        <IconButton variant="transparent" onClick={fetchSuggestions}>
          <ArrowPath />
        </IconButton>
      </div>

      <div className="flex flex-wrap items-center gap-6 px-6 py-4">
        <div className="flex items-center gap-2">
          <Label htmlFor="warehouse">Warehouse</Label>
          <select
            id="warehouse"
            className="bg-ui-bg-field border-ui-border-base txt-compact-small rounded-md border px-3 py-1.5"
            value={locationId}
            onChange={(event) => setLocationId(event.target.value)}
          >
            {warehouses.map((warehouse) => (
              <option
                key={warehouse.stock_location_id}
                value={warehouse.stock_location_id}
              >
                {warehouse.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <Switch
            id="include-skipped"
            checked={includeSkipped}
            onCheckedChange={setIncludeSkipped}
          />
          <Label htmlFor="include-skipped" className="cursor-pointer">
            Show items the engine decided against
          </Label>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-3 px-6 py-8">
          <Text className="text-ui-fg-error">{error}</Text>
          <Button variant="secondary" onClick={fetchSuggestions}>
            Retry
          </Button>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar
            filterDefinitions={filterDefinitions}
            searchField="item"
            searchPlaceholder="Search items..."
            savedViewsKey="reorder-suggestions-views"
          />
          <DataTable.Table />
          <DataTable.Pagination />
        </DataTable>
      )}

      <ExplanationDrawer
        suggestion={selected}
        itemLabel={selected ? itemName(selected.inventory_item_id) : ""}
        onClose={() => setSelected(null)}
        onRefresh={fetchSuggestions}
        onCreated={(purchaseOrderId) => {
          setSelected(null)
          navigate(`/purchase-orders/${purchaseOrderId}`)
        }}
      />
    </Container>
  )
}

/**
 * The full derivation behind one row, and the conversion action.
 *
 * A drawer rather than more columns: eight explanation terms plus actions do not
 * fit a table without truncation, and truncating the explanation would defeat
 * the point of showing it.
 */
const ExplanationDrawer = ({
  suggestion,
  itemLabel,
  onClose,
  onCreated,
  onRefresh,
}: {
  suggestion: Suggestion | null
  itemLabel: string
  onClose: () => void
  onCreated: (purchaseOrderId: string) => void
  /** Re-read the list: accepting a late arrival changes what the row says. */
  onRefresh: () => void
}) => {
  const [unitPrice, setUnitPrice] = useState("")
  const [creating, setCreating] = useState(false)
  const [accepting, setAccepting] = useState(false)

  useEffect(() => {
    setUnitPrice("")
  }, [suggestion?.inventory_item_id])

  if (!suggestion) {
    return null
  }

  const meta = statusMeta[suggestion.status]

  /**
   * Record that a late arrival is acceptable.
   *
   * Posted against the ORDER, not the suggestion: a replenishment run creates
   * suggestion rows rather than updating them, so an acknowledgement stored
   * there would be gone by the next run.
   */
  const handleAcceptLate = async (): Promise<void> => {
    const orderId = suggestion?.fulfilment?.purchase_order_id
    if (!orderId) {
      return
    }
    setAccepting(true)
    try {
      const response = await fetch(
        `/admin/purchase-orders/${orderId}/accept-late`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({}),
        }
      )
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        toast.error(data?.error?.message ?? "Could not record the acceptance")
        return
      }
      toast.success("Recorded — this order is no longer flagged")
      onRefresh()
      onClose()
    } catch {
      toast.error("Could not record the acceptance")
    } finally {
      setAccepting(false)
    }
  }

  const handleCreatePo = async (): Promise<void> => {
    if (!suggestion.vendor_id || !suggestion.suggested_quantity) {
      toast.error("This item has no vendor to order from")
      return
    }
    const price = Number(unitPrice)
    if (!Number.isFinite(price) || price < 0) {
      toast.error("Enter the agreed unit price")
      return
    }

    setCreating(true)
    try {
      // Expected delivery is today plus the lead time the suggestion used —
      // the same number the decision was made on, so the PO and the reasoning
      // behind it cannot drift apart.
      const leadDays = suggestion.lead_time_days ?? 0
      const expected = new Date(Date.now() + leadDays * 86_400_000)

      const response = await fetch("/admin/purchase-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          vendor_id: suggestion.vendor_id,
          order_date: new Date().toISOString(),
          expected_delivery_date: expected.toISOString(),
          // The position and the trigger it was measured against, rather than
          // days of cover: cover is derived from those two, and the note has to
          // still make sense when someone reads it months later with the
          // suggestion long superseded.
          notes: `Raised from replenishment run ${suggestion.run_id} — position ${suggestion.inventory_position} against a reorder point of ${suggestion.reorder_point}, ${leadDays}-day lead time`,
          line_items: [
            {
              part_id: suggestion.inventory_item_id,
              description: itemLabel,
              quantity_ordered: suggestion.suggested_quantity,
              unit_price: price,
            },
          ],
        }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "Could not create the purchase order")
        return
      }

      /*
       * Record the order on the suggestion that prompted it.
       *
       * Best-effort: the PO exists either way, and failing the whole action
       * because a marker did not save would be worse than a suggestion that
       * still reads as open.
       */
      try {
        await fetch(`/admin/reorder-suggestions/${suggestion.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ purchase_order_id: data.purchase_order.id }),
        })
      } catch {
        // Deliberately swallowed — see above.
      }

      toast.success(
        `Draft ${data.purchase_order.po_number} created — review and submit it`
      )
      onCreated(data.purchase_order.id)
    } catch {
      toast.error("Could not create the purchase order")
    } finally {
      setCreating(false)
    }
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{itemLabel}</Drawer.Title>
          <Badge color={meta.color}>{meta.label}</Badge>
        </Drawer.Header>

        <Drawer.Body className="flex flex-col gap-6 overflow-y-auto">
          {/*
            The order, first — above the derivation.

            Once something has been ordered, "what is happening to it" displaces
            "why was this suggested" as the question being asked. A buyer
            opening a row marked "Needs a decision" wants the problem and the
            options, not a safety-stock calculation they can scroll to.
          */}
          {suggestion.fulfilment?.state !== "unordered" && (
            <FulfilmentPanel
              fulfilment={suggestion.fulfilment}
              depletionDate={suggestion.projected_depletion_date}
              suggestedQuantity={suggestion.suggested_quantity}
              onOpenOrder={() =>
                onCreated(String(suggestion.fulfilment.purchase_order_id))
              }
              accepting={accepting}
              onAcceptLate={handleAcceptLate}
            />
          )}

          <Text className="text-ui-fg-subtle">{meta.hint}</Text>

          <div>
            <Heading level="h3" className="mb-3">
              How this was calculated
            </Heading>
            {/* Position is shown in PARTS. "Why is the position 40 when there
                are 300 on the shelf?" is answered by `committed`, and a total
                alone cannot answer it. */}
            <div className="grid grid-cols-2 gap-3">
              <Term label="On hand" value={String(suggestion.on_hand)} />
              <Term label="Reserved" value={`− ${suggestion.reserved}`} />
              <Term label="On order" value={`+ ${suggestion.on_order}`} />
              <Term
                label="Committed to indents"
                value={`− ${suggestion.committed}`}
              />
              <Term
                label="Inventory position"
                value={String(suggestion.inventory_position)}
                emphasis
              />
              <Term
                label="Reorder point"
                value={String(suggestion.reorder_point)}
                emphasis
              />
              <Term
                label="Demand"
                value={`${round(suggestion.consumption_rate_per_day)} / day ± ${round(
                  suggestion.demand_stddev_per_day
                )}`}
              />
              <Term
                label="History used"
                value={`${suggestion.sample_days} day${
                  suggestion.sample_days === 1 ? "" : "s"
                } (${suggestion.demand_source})`}
              />
              <Term
                label="Protection period"
                value={`${suggestion.protection_period_days} days = ${suggestion.lead_time_days} lead + ${suggestion.review_period_days} wait`}
              />
              <Term
                label="Safety stock"
                value={String(suggestion.safety_stock)}
              />
              <Term
                label="Order up to"
                value={String(suggestion.order_up_to)}
                emphasis
              />
              <Term
                label="Cycle cover"
                value={`${suggestion.cycle_cover_days} days`}
              />
            </div>
          </div>

          {/* The constraint trail, which IS the answer to "why that number?".
              Every step is recorded, including the ones that changed nothing —
              a step that silently did nothing is indistinguishable from a step
              that never ran. */}
          {suggestion.constraint_trail.length > 0 && (
            <div>
              <Heading level="h3" className="mb-3">
                How the quantity was adjusted
              </Heading>
              {suggestion.constraint_trail.map((step) => (
                <div
                  key={step.step}
                  className="border-ui-border-base border-b py-2 last:border-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Text size="small" weight="plus">
                      {step.step.replace(/_/g, " ")}
                    </Text>
                    <Text
                      size="small"
                      className={
                        step.after === step.before
                          ? "text-ui-fg-muted tabular-nums"
                          : "tabular-nums"
                      }
                    >
                      {Math.round(step.before)} → {Math.round(step.after)}
                    </Text>
                  </div>
                  <Text size="small" className="text-ui-fg-subtle">
                    {step.why}
                  </Text>
                </div>
              ))}
            </div>
          )}

          <div>
            <Heading level="h3" className="mb-3">
              Dates
            </Heading>
            <div className="grid grid-cols-2 gap-3">
              <Term
                label="Runs low"
                value={formatDate(suggestion.projected_depletion_date)}
              />
              <Term
                label="Latest safe order"
                value={formatDate(suggestion.latest_safe_order_date)}
              />
              <Term
                label="Order by"
                value={formatDate(suggestion.recommended_order_date)}
                emphasis
              />
              <Term
                label="Status"
                value={
                  suggestion.is_overdue
                    ? `${suggestion.days_overdue} day(s) late`
                    : "On time"
                }
              />
            </div>
            {suggestion.recommended_order_date !==
              suggestion.latest_safe_order_date && (
              <Text size="small" className="text-ui-fg-subtle mt-2">
                Brought forward to the last day this supplier accepts orders
                before the latest safe date.
              </Text>
            )}
          </div>

          {suggestion.exception_codes.length > 0 && (
            <div>
              <Heading level="h3" className="mb-2">
                Flags
              </Heading>
              {suggestion.exception_codes.map((code) => (
                <Text key={code} size="small" className="text-ui-fg-subtle">
                  · {code.replace(/_/g, " ")}
                </Text>
              ))}
            </div>
          )}

          {suggestion.should_order && suggestion.vendor_id && (
            <div className="border-ui-border-base flex flex-col gap-3 rounded-lg border p-4">
              <Heading level="h3">Create a draft purchase order</Heading>
              <Text className="text-ui-fg-subtle" size="small">
                Creates a DRAFT against the preferred vendor. Nothing is submitted
                — you review and send it.
              </Text>
              <div className="flex flex-col gap-2">
                <Label htmlFor="unit-price">Agreed unit price</Label>
                <Input
                  id="unit-price"
                  type="number"
                  min={0}
                  placeholder="0.00"
                  value={unitPrice}
                  onChange={(event) => setUnitPrice(event.target.value)}
                />
                {/* Not pre-filled from the vendor mapping: the price is
                    confidential (SC-2) and this screen does not return it, so
                    the buyer confirms what they have actually agreed. */}
              </div>
            </div>
          )}
        </Drawer.Body>

        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {/*
            An order already raised replaces the action rather than sitting
            beside it. Offering "Create Draft PO" next to "already ordered"
            invites the duplicate the whole marker exists to prevent.
          */}
          {suggestion.purchase_order_id ? (
            <Button
              variant="primary"
              // `onCreated` already navigates to a purchase order; reusing it
              // keeps one route-building path rather than two that can drift.
              onClick={() => onCreated(String(suggestion.purchase_order_id))}
            >
              Review Draft Order
            </Button>
          ) : (
            suggestion.should_order &&
            suggestion.vendor_id && (
              <PermissionGate resource="purchase_order" action="create">
                <Button
                  variant="primary"
                  isLoading={creating}
                  // `isLoading` is presentational and leaves the button
                  // clickable; without this a second click raises a second
                  // draft for the same item.
                  disabled={creating}
                  onClick={handleCreatePo}
                >
                  Create Draft PO
                </Button>
              </PermissionGate>
            )
          )}
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

/**
 * What has happened to this suggestion, and what to do about it.
 *
 * The badge on the table names the stage; this explains it and — when the
 * order cannot arrive in time — offers the responses that fit. "Needs a
 * decision" without options is just a label, and a buyer who cannot act on a
 * warning eventually stops reading it.
 */
const FulfilmentPanel = ({
  fulfilment,
  depletionDate,
  suggestedQuantity,
  onOpenOrder,
  onAcceptLate,
  accepting,
}: {
  fulfilment: Suggestion["fulfilment"]
  depletionDate: string | null
  suggestedQuantity: number | null
  onOpenOrder: () => void
  onAcceptLate: () => void
  accepting: boolean
}) => {
  const {
    state,
    label,
    po_number,
    expected_delivery_date,
    quantity_ordered,
    quantity_received,
    is_late,
    days_late,
    late_accepted,
  } = fulfilment

  /*
   * The order covers less than the engine asked for.
   *
   * Worth stating separately from lateness: an order can be on time and still
   * short, usually because someone edited the quantity down. Both are true at
   * once often enough that collapsing them would hide one.
   */
  const shortfall =
    suggestedQuantity != null &&
    quantity_ordered != null &&
    quantity_ordered < suggestedQuantity
      ? suggestedQuantity - quantity_ordered
      : 0

  return (
    <div
      className={`rounded-lg border p-4 ${
        is_late ? "border-ui-border-error" : "border-ui-border-base"
      }`}
    >
      <div className="mb-2 flex items-center gap-2">
        <Heading level="h3">
          {is_late ? "Needs a decision" : "This order"}
        </Heading>
        <Badge color={is_late ? "red" : "grey"} size="2xsmall">
          {label}
        </Badge>
      </div>

      {is_late ? (
        <Text size="small" className="text-ui-fg-subtle">
          {po_number} is expected {formatDate(expected_delivery_date)}, which is{" "}
          {days_late} {days_late === 1 ? "day" : "days"} after this item runs out
          on {formatDate(depletionDate)}. Ordering again will not make it
          arrive sooner — these are the ways out.
        </Text>
      ) : (
        <Text size="small" className="text-ui-fg-subtle">
          {po_number}
          {expected_delivery_date
            ? ` · expected ${formatDate(expected_delivery_date)}`
            : ""}
          {quantity_ordered != null ? ` · ${quantity_ordered} ordered` : ""}
          {state === "partial" && quantity_received != null
            ? `, ${quantity_received} received`
            : ""}
        </Text>
      )}

      {shortfall > 0 && (
        <Text size="small" className="text-ui-fg-subtle mt-2">
          The order covers {quantity_ordered} against a suggested{" "}
          {suggestedQuantity} — {shortfall} short.
        </Text>
      )}

      {/*
        Options, not instructions. The engine cannot know whether the vendor
        can be hurried, whether a second supplier is worth the premium, or
        whether a few days short of stock actually matters for this item —
        those are judgements, and the buyer holds the context for them.
      */}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" size="small" onClick={onOpenOrder}>
          Open {po_number ?? "order"}
        </Button>
        {is_late && (
          <Button
            variant="secondary"
            size="small"
            isLoading={accepting}
            disabled={accepting}
            onClick={onAcceptLate}
          >
            Accept the shortfall
          </Button>
        )}
      </div>

      {is_late && (
        <Text size="small" className="text-ui-fg-muted mt-3">
          Accepting changes nothing about the goods — no date moves and no stock
          arrives sooner. It records that somebody weighed the shortfall and
          chose to live with it, so this stops asking.
        </Text>
      )}

      {late_accepted && (
        <Text size="small" className="text-ui-fg-subtle mt-3">
          A late arrival was accepted on this order, so it is no longer flagged
          for a decision.
        </Text>
      )}
    </div>
  )
}

const Term = ({
  label,
  value,
  emphasis,
}: {
  label: string
  value: string
  emphasis?: boolean
}) => (
  <div className="flex flex-col gap-1">
    <Text size="small" className="text-ui-fg-subtle">
      {label}
    </Text>
    <Text className={emphasis ? "font-medium tabular-nums" : "tabular-nums"}>
      {value}
    </Text>
  </div>
)

export const config = defineRouteConfig({
  label: "Reorder Suggestions",
  icon: Bolt,
})

const ReorderSuggestionsPageGated = () => (
  <ModuleGate resource="reorder_rule" label="Reorder Suggestions">
    <ReorderSuggestionsPage />
  </ModuleGate>
)

export default ReorderSuggestionsPageGated
