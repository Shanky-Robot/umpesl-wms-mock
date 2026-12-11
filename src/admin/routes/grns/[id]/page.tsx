import {
  Badge,
  Button,
  Container,
  Heading,
  IconButton,
  Input,
  Table,
  Text,
  Toaster,
  toast,
} from "@medusajs/ui"
import { ArrowLeft, ArrowPath } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useParams } from "react-router-dom"

import { PermissionGate } from "../../../components/permission-gate"
import { useDistributionLookups } from "../../../hooks/use-distribution-lookups"

/**
 * Dispatch note detail, and the receive action (F4.1 §6.2, FR-16, FR-17).
 *
 * **A variance needs a reason, in either direction.** Receiving less than was
 * sent and receiving more are both facts someone will have to explain later. The
 * API enforces this; the form enforces it too, so the user learns why at the
 * point of typing rather than from a rejected request.
 *
 * Receive is gated separately from dispatch (SC-5): one principal able to do both
 * can record a delivery that never happened.
 */

interface GrnLine {
  id: string
  inventory_item_id: string
  quantity_dispatched: number
  quantity_received: number
  variance_reason: string | null
  uom: string
}

interface Grn {
  id: string
  grn_number: string
  indent_id: string | null
  from_location_id: string
  to_location_id: string
  status: string
  dispatched_at: string
  dispatched_by: string
  received_at: string | null
  received_by: string | null
  vehicle_ref: string | null
  notes: string | null
  lines?: GrnLine[]
}

const statusColors: Record<
  string,
  "green" | "blue" | "orange" | "red" | "grey" | "purple"
> = {
  dispatched: "blue",
  in_transit: "orange",
  received: "green",
  partially_received: "orange",
  cancelled: "red",
}

const formatDate = (value: string | null): string =>
  value ? new Date(value).toLocaleString() : "—"

const GrnDetailPage = () => {
  const { id } = useParams()
  const { locationName, itemName } = useDistributionLookups()

  const [grn, setGrn] = useState<Grn | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  /**
   * Held in refs, not state: a keystroke must not re-render the page or the
   * input loses focus after every character. Each row tracks its own variance
   * locally, so the live red highlight survives the change. See `ReceiveRow`.
   */
  const received = useRef<Record<string, string>>({})
  const reasons = useRef<Record<string, string>>({})

  const fetchGrn = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch(`/admin/grns/${id}`, {
        credentials: "include",
      })
      if (!response.ok) {
        setGrn(null)
        return
      }
      const data = await response.json()
      setGrn(data.grn)

      // Cleared so a refetch after recording does not carry the previous
      // numbers forward, then seeded with the same defaults each row renders.
      //
      // Seeded here rather than from inside the row so this page stays the only
      // writer of its own refs. It also matters for correctness: submit falls
      // back to `quantity_dispatched` and omits the reason entirely, so an
      // untouched line would otherwise lose an already-recorded quantity or
      // variance reason — and fail validation for a reason it already has.
      received.current = {}
      reasons.current = {}
      for (const line of data.grn?.lines ?? []) {
        received.current[line.inventory_item_id] = String(
          line.quantity_received || line.quantity_dispatched
        )
        reasons.current[line.inventory_item_id] = line.variance_reason ?? ""
      }
    } catch {
      setGrn(null)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    fetchGrn()
  }, [fetchGrn])

  const lines = useMemo(() => grn?.lines ?? [], [grn])

  const handleReceive = async (): Promise<void> => {
    // Re-derived at submit time from the registries rather than tracked as the
    // user types — the row shows the requirement live, this enforces it.
    const missing = lines.filter((line) => {
      const quantity = Number(
        received.current[line.inventory_item_id] ?? line.quantity_dispatched
      )
      return (
        quantity !== line.quantity_dispatched &&
        !reasons.current[line.inventory_item_id]?.trim()
      )
    })

    if (missing.length) {
      toast.error(
        `A reason is required for ${missing
          .map((line) => itemName(line.inventory_item_id))
          .join(", ")}`
      )
      return
    }

    setBusy(true)
    try {
      const response = await fetch(`/admin/grns/${id}/receive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          lines: lines.map((line) => ({
            inventory_item_id: line.inventory_item_id,
            quantity_received: Number(
              received.current[line.inventory_item_id] ?? line.quantity_dispatched
            ),
            variance_reason:
              reasons.current[line.inventory_item_id]?.trim() || undefined,
          })),
        }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "The receipt was refused")
        return
      }

      toast.success("Receipt recorded")
      await fetchGrn()
    } catch {
      toast.error("The receipt could not be recorded")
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

  if (!grn) {
    return (
      <Container className="flex flex-col items-center gap-3 py-20">
        <Text>Dispatch note not found</Text>
        <Link to="/grns" className="text-ui-fg-interactive hover:underline">
          Back to dispatch notes
        </Link>
      </Container>
    )
  }

  const canReceive = ["dispatched", "in_transit", "partially_received"].includes(
    grn.status
  )

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-3">
          <Link to="/grns">
            <IconButton variant="transparent">
              <ArrowLeft />
            </IconButton>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Heading level="h1">{grn.grn_number}</Heading>
              <Badge color={statusColors[grn.status] ?? "grey"}>
                {grn.status.replace(/_/g, " ")}
              </Badge>
            </div>
            <Text className="text-ui-fg-subtle">
              {locationName(grn.from_location_id)} →{" "}
              {locationName(grn.to_location_id)}
            </Text>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <IconButton variant="transparent" onClick={fetchGrn}>
            <ArrowPath />
          </IconButton>
          {canReceive && (
            <PermissionGate resource="grn" action="receive">
              <Button variant="primary" disabled={busy} onClick={handleReceive}>
                Record Receipt
              </Button>
            </PermissionGate>
          )}
        </div>
      </div>

      <div className="grid gap-6 px-6 py-6 md:grid-cols-4">
        <Field label="Dispatched" value={formatDate(grn.dispatched_at)} />
        <Field label="Dispatched by" value={grn.dispatched_by} />
        <Field label="Received" value={formatDate(grn.received_at)} />
        <Field label="Received by" value={grn.received_by ?? "—"} />
        <Field
          label="Against"
          value={grn.indent_id ? "Indent" : "Warehouse push (no request)"}
        />
        <Field label="Vehicle" value={grn.vehicle_ref ?? "—"} />
        {grn.notes && (
          <div className="md:col-span-2">
            <Field label="Notes" value={grn.notes} />
          </div>
        )}
      </div>

      <div className="px-6 py-6">
        <Heading level="h2" className="mb-4">
          Lines
        </Heading>

        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Item</Table.HeaderCell>
              <Table.HeaderCell className="text-right">Dispatched</Table.HeaderCell>
              <Table.HeaderCell className="text-right">Received</Table.HeaderCell>
              <Table.HeaderCell>Variance reason</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {lines.map((line) => (
              <ReceiveRow
                key={line.id}
                line={line}
                itemLabel={itemName(line.inventory_item_id)}
                editable={canReceive}
                onQuantityChange={(value) => {
                  received.current[line.inventory_item_id] = value
                }}
                onReasonChange={(value) => {
                  reasons.current[line.inventory_item_id] = value
                }}
              />
            ))}
          </Table.Body>
        </Table>

      </div>
    </Container>
  )
}

/**
 * One receipt line, owning its own quantity and reason.
 *
 * Local state is the point: the variance highlight has to update as the user
 * types, but lifting the value to the page would re-render the whole table and
 * cost the input its focus. So the row re-renders alone and reports each change
 * to the page, which records it for submit.
 *
 * The row reports rather than writing into the page's refs directly: mutating a
 * prop is invisible to React and rejected by `react-hooks/immutability`. The
 * page seeds those refs when it loads the GRN, so an untouched line still
 * submits its default without the row having to write one during render.
 */
const ReceiveRow = ({
  line,
  itemLabel,
  editable,
  onQuantityChange,
  onReasonChange,
}: {
  line: GrnLine
  itemLabel: string
  editable: boolean
  onQuantityChange: (value: string) => void
  onReasonChange: (value: string) => void
}) => {
  const [quantity, setQuantity] = useState(
    String(line.quantity_received || line.quantity_dispatched)
  )
  const [reason, setReason] = useState(line.variance_reason ?? "")

  const isVariance = Number(quantity) !== line.quantity_dispatched
  const reasonMissing = isVariance && !reason.trim()

  return (
    <Table.Row>
      <Table.Cell>{itemLabel}</Table.Cell>
      <Table.Cell className="text-right">
        {line.quantity_dispatched} {line.uom}
      </Table.Cell>
      <Table.Cell className="text-right">
        {editable ? (
          <Input
            type="number"
            min={0}
            className="w-24"
            value={quantity}
            onChange={(event) => {
              setQuantity(event.target.value)
              onQuantityChange(event.target.value)
            }}
          />
        ) : (
          <Text
            className={
              line.quantity_received !== line.quantity_dispatched
                ? "text-ui-fg-error font-medium"
                : ""
            }
          >
            {line.quantity_received}
          </Text>
        )}
      </Table.Cell>
      <Table.Cell>
        {editable ? (
          <Input
            placeholder={isVariance ? "Required — what happened?" : "Not needed"}
            disabled={!isVariance}
            className={reasonMissing ? "border-ui-border-error" : ""}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              onReasonChange(event.target.value)
            }}
          />
        ) : (
          <Text className="text-ui-fg-subtle">{line.variance_reason ?? "—"}</Text>
        )}
      </Table.Cell>
    </Table.Row>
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

export default GrnDetailPage
