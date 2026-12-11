import {
  Badge,
  Button,
  Container,
  Heading,
  IconButton,
  Table,
  Text,
  Toaster,
  toast,
} from "@medusajs/ui"
import { ArrowLeft, ArrowPath, TruckFast } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"

import { AuditTimeline } from "../../../components/audit-timeline"
import { EntityName } from "../../../components/entity-name"
import { PermissionGate } from "../../../components/permission-gate"
import { QuantityCell } from "../../../components/quantity-cell"
import { useDistributionLookups } from "../../../hooks/use-distribution-lookups"

/**
 * Indent detail — the whole lifecycle in one place (F4.1 FR-12…FR-14).
 *
 * **Requested and approved sit side by side and always both render.** The store
 * must be able to see what the warehouse actually granted, not a single number
 * that quietly replaced its request (FR-13). An un-decided line shows "—", not
 * zero: "not yet looked at" and "refused" are different facts.
 *
 * Dispatch happens from here rather than a separate create screen, because
 * creating a GRN *is* the dispatch — document, stock movement and ledger entry
 * are one act. A standalone form would imply a paper-only GRN exists.
 */

interface IndentLine {
  id: string
  inventory_item_id: string
  quantity_requested: number
  quantity_approved: number | null
  quantity_dispatched: number
  uom: string
  status: string
  notes: string | null
}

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
  approved_at: string | null
  notes: string | null
  lines?: IndentLine[]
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

const IndentDetailPage = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { locationName, itemName } = useDistributionLookups()

  const [indent, setIndent] = useState<Indent | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  /**
   * Approval and dispatch quantities, keyed by item id, held in REFS rather
   * than state: a keystroke must not re-render the page, or the input loses
   * focus after every character. See `QuantityCell`.
   */
  const approvals = useRef<Record<string, string>>({})
  const dispatches = useRef<Record<string, string>>({})

  const fetchIndent = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch(`/admin/indents/${id}`, {
        credentials: "include",
      })
      if (!response.ok) {
        setIndent(null)
        return
      }
      const data = await response.json()
      setIndent(data.indent)

      // Reset the registries so a refetch after an action does not carry the
      // previous screen's numbers forward, then seed them with the same
      // defaults the inputs render.
      //
      // Seeding here rather than from inside QuantityCell keeps this page the
      // only writer of its own refs. It also matters for correctness: the
      // submit path falls back to `quantity_requested`, which is not the value
      // an untouched approval input shows once `quantity_approved` is set.
      approvals.current = {}
      dispatches.current = {}
      for (const line of data.indent?.lines ?? []) {
        const approved = line.quantity_approved ?? line.quantity_requested
        approvals.current[line.inventory_item_id] = String(approved)
        dispatches.current[line.inventory_item_id] = String(
          Math.max(0, approved - line.quantity_dispatched)
        )
      }
    } catch {
      setIndent(null)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    fetchIndent()
  }, [fetchIndent])

  /**
   * POST to a sub-route and refetch. Every action on this page is
   * "mutate, then re-read" — the server owns the resulting status, and guessing
   * it client-side is how a UI ends up disagreeing with the record.
   */
  const act = async (
    path: string,
    body: unknown,
    successMessage: string
  ): Promise<boolean> => {
    setBusy(true)
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body ?? {}),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        toast.error(data?.error?.message ?? "The action was refused")
        return false
      }

      toast.success(successMessage)
      await fetchIndent()
      return true
    } catch {
      toast.error("The action could not be completed")
      return false
    } finally {
      setBusy(false)
    }
  }

  const lines = useMemo(() => indent?.lines ?? [], [indent])

  const handleApprove = async (): Promise<void> => {
    const decisions = lines
      .map((line) => ({
        inventory_item_id: line.inventory_item_id,
        quantity_approved: Number(
          approvals.current[line.inventory_item_id] ?? line.quantity_requested
        ),
      }))
      .filter((decision) => Number.isFinite(decision.quantity_approved))

    const over = decisions.find((decision) => {
      const line = lines.find(
        (l) => l.inventory_item_id === decision.inventory_item_id
      )
      return line && decision.quantity_approved > line.quantity_requested
    })
    if (over) {
      // The API rejects this too; catching it here saves a round trip and
      // explains it in terms of the row the user is looking at.
      toast.error(
        `Cannot approve more than requested for ${itemName(over.inventory_item_id)}`
      )
      return
    }

    await act(`/admin/indents/${id}/approve`, { lines: decisions }, "Indent approved")
  }

  const handleDispatch = async (): Promise<void> => {
    const dispatchLines = lines
      .map((line) => ({
        inventory_item_id: line.inventory_item_id,
        quantity_dispatched: Number(
          dispatches.current[line.inventory_item_id] ?? 0
        ),
      }))
      .filter((line) => line.quantity_dispatched > 0)

    if (dispatchLines.length === 0) {
      toast.error("Nothing to dispatch")
      return
    }

    setBusy(true)
    try {
      const response = await fetch("/admin/grns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ indent_id: id, lines: dispatchLines }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        toast.error(data?.error?.message ?? "The dispatch was refused")
        return
      }

      toast.success(`Dispatched as ${data.grn.grn_number}`)
      navigate(`/grns/${data.grn.id}`)
    } catch {
      toast.error("The dispatch could not be completed")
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

  if (!indent) {
    return (
      <Container className="flex flex-col items-center gap-3 py-20">
        <Text>Indent not found</Text>
        <Link to="/indents" className="text-ui-fg-interactive hover:underline">
          Back to indents
        </Link>
      </Container>
    )
  }

  const canSubmit = indent.status === "draft"
  const canApprove = indent.status === "submitted"
  const canDispatch =
    indent.status === "approved" || indent.status === "partially_fulfilled"
  const canCancel = !["fulfilled", "cancelled"].includes(indent.status)

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-3">
          <Link to="/indents">
            <IconButton variant="transparent">
              <ArrowLeft />
            </IconButton>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Heading level="h1">{indent.indent_number}</Heading>
              <Badge color={statusColors[indent.status] ?? "grey"}>
                {indent.status.replace(/_/g, " ")}
              </Badge>
            </div>
            <Text className="text-ui-fg-subtle">
              {locationName(indent.store_location_id)} ←{" "}
              {locationName(indent.warehouse_location_id)}
            </Text>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <IconButton variant="transparent" onClick={fetchIndent}>
            <ArrowPath />
          </IconButton>

          {/* Each action needs BOTH the permission and the right status. The
              permission decides who may ever do it; the status decides whether
              it makes sense now. */}
          {canSubmit && (
            <PermissionGate resource="indent" action="submit">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  act(`/admin/indents/${id}/submit`, {}, "Indent submitted")
                }
              >
                Submit
              </Button>
            </PermissionGate>
          )}

          {canApprove && (
            <PermissionGate resource="indent" action="approve">
              <Button variant="primary" disabled={busy} onClick={handleApprove}>
                Approve
              </Button>
            </PermissionGate>
          )}

          {canDispatch && (
            <PermissionGate resource="grn" action="dispatch">
              <Button variant="primary" disabled={busy} onClick={handleDispatch}>
                <TruckFast />
                Dispatch
              </Button>
            </PermissionGate>
          )}

          {canCancel && (
            <PermissionGate resource="indent" action="cancel">
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  act(`/admin/indents/${id}/cancel`, {}, "Indent cancelled")
                }
              >
                Cancel
              </Button>
            </PermissionGate>
          )}
        </div>
      </div>

      <div className="grid gap-6 px-6 py-6 md:grid-cols-4">
        <Field label="Requested" value={formatDate(indent.requested_date)} />
        <Field label="Required by" value={formatDate(indent.required_by_date)} />
        <Field label="Requested by">
          <EntityName kind="user" id={indent.requested_by} />
        </Field>
        <Field label="Approved by">
          {indent.approved_by ? (
            <div className="flex items-center gap-1">
              <EntityName kind="user" id={indent.approved_by} />
              <Text className="text-ui-fg-subtle">
                · {formatDate(indent.approved_at)}
              </Text>
            </div>
          ) : (
            <Text>—</Text>
          )}
        </Field>
        <Field label="From">
          <EntityName kind="location" id={indent.warehouse_location_id} />
        </Field>
        <Field label="To">
          <EntityName kind="location" id={indent.store_location_id} />
        </Field>
        {indent.notes && (
          <div className="md:col-span-4">
            <Field label="Notes" value={indent.notes} />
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
              <Table.HeaderCell className="text-right">Requested</Table.HeaderCell>
              <Table.HeaderCell className="text-right">Approved</Table.HeaderCell>
              <Table.HeaderCell className="text-right">Dispatched</Table.HeaderCell>
              {canApprove && (
                <Table.HeaderCell className="text-right">
                  Approve qty
                </Table.HeaderCell>
              )}
              {canDispatch && (
                <Table.HeaderCell className="text-right">
                  Dispatch qty
                </Table.HeaderCell>
              )}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {lines.map((line) => (
              <Table.Row key={line.id}>
                <Table.Cell>{itemName(line.inventory_item_id)}</Table.Cell>
                <Table.Cell className="text-right">
                  {line.quantity_requested} {line.uom}
                </Table.Cell>
                <Table.Cell className="text-right">
                  {/* Null means "not yet decided", which is not the same fact as
                      an approved zero — so it must not render as 0. */}
                  {line.quantity_approved == null ? (
                    <Text className="text-ui-fg-muted">—</Text>
                  ) : (
                    <Text
                      className={
                        line.quantity_approved < line.quantity_requested
                          ? "text-ui-fg-error font-medium"
                          : "font-medium"
                      }
                    >
                      {line.quantity_approved}
                    </Text>
                  )}
                </Table.Cell>
                <Table.Cell className="text-right">
                  {line.quantity_dispatched}
                </Table.Cell>
                {canApprove && (
                  <Table.Cell className="text-right">
                    <QuantityCell
                      initialValue={
                        line.quantity_approved ?? line.quantity_requested
                      }
                      max={line.quantity_requested}
                      onValueChange={(value) => {
                        approvals.current[line.inventory_item_id] = value
                      }}
                    />
                  </Table.Cell>
                )}
                {canDispatch && (
                  <Table.Cell className="text-right">
                    <QuantityCell
                      initialValue={Math.max(
                        0,
                        (line.quantity_approved ?? line.quantity_requested) -
                          line.quantity_dispatched
                      )}
                      onValueChange={(value) => {
                        dispatches.current[line.inventory_item_id] = value
                      }}
                    />
                  </Table.Cell>
                )}
              </Table.Row>
            ))}
          </Table.Body>
        </Table>

        {canApprove && (
          <Text className="text-ui-fg-subtle mt-3 text-sm">
            Approving less than requested needs no justification — it is a decision
            the warehouse is entitled to make. A receipt variance is different, and
            does require a reason.
          </Text>
        )}
      </div>

      {/* Who moved this to which status, and when. The audit trail recorded it
          all along; nothing on this screen surfaced it, so the question had to
          be answered from a different page. */}
      <AuditTimeline kind="indent" id={indent.id} />
    </Container>
  )
}

/** Label-over-value pair, the layout the PO detail page uses. */
const Field = ({
  label,
  value,
  children,
}: {
  label: string
  value?: string
  children?: React.ReactNode
}) => (
  <div className="flex flex-col gap-1">
    <Text size="small" className="text-ui-fg-subtle">
      {label}
    </Text>
    {/* `children` so a field can hold a resolved reference rather than only a
        string — the whole point of naming records instead of printing ids. */}
    {children ?? <Text>{value}</Text>}
  </div>
)

export default IndentDetailPage
