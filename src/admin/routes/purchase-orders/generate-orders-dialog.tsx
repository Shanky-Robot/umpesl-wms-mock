import { Badge, Button, Checkbox, FocusModal, Heading, Text, toast } from "@medusajs/ui"
import { Spinner, TriangleDownMini, TriangleRightMini } from "@medusajs/icons"
import { Fragment, useMemo, useState } from "react"
import { Link } from "react-router-dom"

/**
 * Propose orders, let a buyer approve or reject each, then raise the approved
 * ones (F5.1 FR-28).
 *
 * **A table, grouped by vendor — not a stack of cards.** The first version put
 * every line in its own card with a paragraph of reasoning underneath. That
 * reads well for one order and is unusable at forty: review feedback was blunt
 * that nobody works through a queue by reading prose. So the default view is
 * scannable rows with two-or-three-word chips, and the full derivation is one
 * click away for the line that makes someone stop.
 *
 * **Grouped by vendor because approval is per basket.** One purchase order per
 * vendor is not a display choice — minimum order value is assessed across the
 * basket (PA-18), so approving half a vendor's lines could drop the order under
 * a threshold it was only clearing as a whole. The checkbox therefore sits on
 * the vendor, and the lines under it are what that decision covers.
 *
 * **Proposing before creating.** Raising everything and letting someone delete
 * what they disagree with commits first and asks afterwards — a rejected
 * purchase order still has a number, an audit trail, and someone to explain it
 * to.
 */

interface ProposalLine {
  inventory_item_id: string
  /**
   * An open draft covering THIS item, if there is one.
   *
   * Per line rather than per basket: one vendor's proposal can cover several
   * items sitting on different orders, so a single id for the group would name
   * whichever matched first and imply it covered the rest.
   */
  purchase_order_id?: string | null
  item_label: string
  quantity: number
  unit_price: string
  line_value: string
  reason_chips: string[]
  justification: string
}

interface Proposal {
  proposal_id: string
  /** Set when these items already have an order raised against them. */
  purchase_order_id?: string | null
  run_id: string
  vendor_id: string
  vendor_name: string
  summary: string
  total_value: string
  order_by: string | null
  lines: ProposalLine[]
}

interface PreviewResult {
  history_days: number
  proposals: Proposal[]
  skipped: string[]
}

type Outcome =
  | { status: "creating" }
  | { status: "created"; po_number?: string; id: string }
  | { status: "failed"; error: string }

/** Two decimals for reading. The exact figure is kept server-side. */
const currency = (value: string): string =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value))

const shortDate = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—"

export function GenerateOrdersButton({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [running, setRunning] = useState(false)
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [approved, setApproved] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({})
  const [creating, setCreating] = useState(false)

  const run = async (): Promise<void> => {
    setRunning(true)
    setPreview(null)
    setOutcomes({})
    setApproved(new Set())
    try {
      const response = await fetch("/admin/replenishment-runs/preview-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({}),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "The replenishment run failed")
        return
      }
      const result = data as PreviewResult
      setPreview(result)

      /*
       * Restore what has already been raised.
       *
       * `outcomes` is component state, so closing the dialog forgot every
       * order it had created and reopening offered the same baskets again.
       * The server now reports the order id alongside each proposal, read from
       * `reorder_suggestion.purchase_order_id` — so the greyed-out state and
       * the link to the PO survive a close, a reload, and a different browser,
       * rather than living only in this component.
       */
      const priorOutcomes: Record<string, Outcome> = {}
      for (const proposal of result.proposals) {
        if (proposal.purchase_order_id) {
          priorOutcomes[proposal.proposal_id] = {
            status: "created",
            id: proposal.purchase_order_id,
          }
        }
      }
      setOutcomes(priorOutcomes)

      // Nothing pre-ticked. A default of "approved" makes the checkbox
      // decorative and turns approval into whatever nobody got round to
      // unticking.
    } catch {
      toast.error("The replenishment run failed")
    } finally {
      setRunning(false)
    }
  }

  const openAndRun = (): void => {
    setOpen(true)
    void run()
  }

  const proposals = preview?.proposals ?? []
  const approvedProposals = useMemo(
    () => proposals.filter((p) => approved.has(p.proposal_id)),
    [proposals, approved]
  )

  const approvedValue = useMemo(
    () =>
      approvedProposals.reduce((sum, p) => sum + Number(p.total_value), 0),
    [approvedProposals]
  )

  const toggle = (id: string): void =>
    setApproved((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })

  const toggleExpanded = (key: string): void =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })

  const allSelected = proposals.length > 0 && approved.size === proposals.length

  const create = async (): Promise<void> => {
    /*
     * Re-entry guard.
     *
     * `isLoading` on the button is presentational — it shows a spinner and
     * leaves the button clickable — so every click during the request fired
     * another full round of orders, and clicking again after success recreated
     * the lot. Three identical drafts were raised this way.
     *
     * Guarded here rather than only on the button because a disabled prop
     * protects one control, whereas this protects the operation.
     */
    if (creating) {
      return
    }
    if (approvedProposals.length === 0) {
      toast.error("Select at least one supplier's order")
      return
    }
    /*
     * Refuse only baskets that are ALREADY ordered, not every click after the
     * first. Outcomes now include orders restored from previous sessions, so
     * "this dialog has created something" is no longer the same question as
     * "this selection has been acted on".
     */
    if (approvedProposals.some((p) => outcomes[p.proposal_id])) {
      toast.error("Some of these orders have already been raised")
      return
    }

    setCreating(true)
    setOutcomes(
      Object.fromEntries(
        approvedProposals.map((p) => [p.proposal_id, { status: "creating" } as Outcome])
      )
    )

    try {
      const response = await fetch("/admin/replenishment-runs/create-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ approved: approvedProposals }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "Could not raise the orders")
        setOutcomes({})
        return
      }

      const next: Record<string, Outcome> = {}
      for (const entry of data.results as {
        proposal_id: string
        status: string
        purchase_order?: { id: string; po_number?: string }
        error?: string
      }[]) {
        next[entry.proposal_id] =
          entry.status === "created"
            ? {
                status: "created",
                id: entry.purchase_order?.id ?? "",
                po_number: entry.purchase_order?.po_number,
              }
            : { status: "failed", error: entry.error ?? "Unknown error" }
      }
      setOutcomes(next)

      const created = Object.values(next).filter((o) => o.status === "created").length
      toast.success(`${created} order${created === 1 ? "" : "s"} created`)
      onDone()
    } catch {
      toast.error("Could not raise the orders")
      setOutcomes({})
    } finally {
      setCreating(false)
    }
  }

  /*
   * How many orders this dialog has actually raised.
   *
   * The trigger read "Generate from Demand" whether or not anything had been
   * generated, so a buyer who had just raised four orders was invited to do it
   * again with no sign the first attempt had worked. Naming the outcome is
   * what distinguishes "not done yet" from "done".
   */
  const createdCount = Object.values(outcomes).filter(
    (outcome) => outcome.status === "created"
  ).length

  return (
    <>
      <Button variant="secondary" onClick={openAndRun}>
        {createdCount > 0
          ? `${createdCount} order${createdCount === 1 ? "" : "s"} raised — review`
          : "Generate from Demand"}
      </Button>

      <FocusModal open={open} onOpenChange={setOpen}>
        <FocusModal.Content>
          <FocusModal.Header>
            <div className="flex w-full items-center justify-between gap-4">
              <div>
                <Heading level="h2">Replenishment proposals</Heading>
                {preview && (
                  <Text size="small" className="text-ui-fg-subtle">
                    Last {preview.history_days} days of demand · {proposals.length}{" "}
                    supplier{proposals.length === 1 ? "" : "s"} ·{" "}
                    {approved.size} selected
                    {approved.size > 0 && ` · ${currency(String(approvedValue))}`}
                  </Text>
                )}
              </div>
              <Button
                variant="primary"
                isLoading={creating}
                // `isLoading` alone leaves the button live; each of these is a
                // real reason the action must not run again.
                disabled={
                  approved.size === 0 ||
                  creating ||
                  // Every ticked basket already has an order behind it.
                  approvedProposals.every((p) => Boolean(outcomes[p.proposal_id]))
                }
                onClick={create}
              >
                {createdCount > 0
                  ? "Orders raised"
                  : `Create ${approved.size > 0 ? `${approved.size} ` : ""}order${
                      approved.size === 1 ? "" : "s"
                    }`}
              </Button>
            </div>
          </FocusModal.Header>

          <FocusModal.Body className="overflow-y-auto p-6">
            {running && (
              <div className="flex items-center gap-2">
                <Spinner className="animate-spin" />
                <Text>Reading demand and working out what needs ordering…</Text>
              </div>
            )}

            {preview && proposals.length === 0 && (
              <Text className="text-ui-fg-subtle">
                Every item is above its reorder point — nothing needs ordering.
              </Text>
            )}

            {proposals.length > 0 && (
              <>
                <div className="mb-3 flex items-center gap-3">
                  {/* Explicit labels rather than a bare tick and cross. Review
                      feedback was that the earlier icon buttons gave no clue
                      which state they were in or what they would do. */}
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() =>
                      setApproved(
                        allSelected
                          ? new Set()
                          : new Set(proposals.map((p) => p.proposal_id))
                      )
                    }
                  >
                    {allSelected ? "Clear all" : "Select all"}
                  </Button>
                  <Text size="small" className="text-ui-fg-muted">
                    One order per supplier — minimum order values apply across
                    the whole basket, so a supplier is approved as a unit.
                  </Text>
                </div>

                <div className="overflow-x-auto">
                  <table className="txt-compact-small w-full text-left">
                    <thead className="text-ui-fg-subtle border-ui-border-base border-b">
                      <tr>
                        <th className="w-8 py-2" />
                        <th className="py-2 pr-4">Item</th>
                        <th className="py-2 pr-4 text-right">Qty</th>
                        <th className="py-2 pr-4 text-right">Unit</th>
                        <th className="py-2 pr-4 text-right">Value</th>
                        <th className="py-2 pr-4">Order by</th>
                        <th className="py-2">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {proposals.map((proposal) => (
                        <VendorGroup
                          key={proposal.proposal_id}
                          proposal={proposal}
                          selected={approved.has(proposal.proposal_id)}
                          outcome={outcomes[proposal.proposal_id]}
                          expanded={expanded}
                          onToggle={() => toggle(proposal.proposal_id)}
                          onToggleLine={toggleExpanded}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Shown as prominently as the proposals. An item the engine
                declined is the thing most likely to bite, and a list of
                successes alone reads as "everything is handled". */}
            {preview && preview.skipped.length > 0 && (
              <div className="border-ui-border-base mt-6 rounded-lg border p-4">
                <Heading level="h3" className="mb-2">
                  Not proposed ({preview.skipped.length})
                </Heading>
                {preview.skipped.map((reason) => (
                  <Text key={reason} size="small" className="text-ui-fg-subtle mb-1">
                    · {reason}
                  </Text>
                ))}
              </div>
            )}
          </FocusModal.Body>
        </FocusModal.Content>
      </FocusModal>
    </>
  )
}

/** A vendor header row followed by its lines. */
function VendorGroup({
  proposal,
  selected,
  outcome,
  expanded,
  onToggle,
  onToggleLine,
}: {
  proposal: Proposal
  selected: boolean
  outcome: Outcome | undefined
  expanded: Set<string>
  onToggle: () => void
  onToggleLine: (key: string) => void
}) {
  /*
   * An order already raised is dimmed, not just uninteractive.
   *
   * A disabled checkbox is a small target and reads as "not ready yet" as
   * easily as "already done" — a buyer scanning the list sees an ordinary row
   * that will not tick. Dimming the whole group says which it is at a glance.
   */
  /*
   * The group dims only when EVERY line is already on an order.
   *
   * A vendor's basket can be part-ordered — Lay's on one draft, Fortune still
   * needing one, both from Metro Foods. Dimming the whole group on the first
   * match would say the vendor was dealt with while a line still needed
   * raising; the per-line treatment below carries the detail either way.
   */
  const linesOrdered = proposal.lines.filter((line) =>
    Boolean(line.purchase_order_id)
  ).length
  const alreadyOrdered =
    outcome?.status === "created" ||
    (proposal.lines.length > 0 && linesOrdered === proposal.lines.length)

  return (
    <>
      <tr
        className={`bg-ui-bg-subtle border-ui-border-base border-b ${
          alreadyOrdered ? "opacity-60" : ""
        }`}
      >
        <td className="py-2 pl-2">
          {/* Disabled once an outcome exists — the decision has been acted on
              and unticking it would imply it could be taken back. */}
          <Checkbox
            checked={selected}
            disabled={Boolean(outcome) || alreadyOrdered}
            onCheckedChange={onToggle}
          />
        </td>
        <td className="py-2 pr-4" colSpan={2}>
          <Text size="small" weight="plus">
            {proposal.vendor_name}
          </Text>
          <Text size="small" className="text-ui-fg-muted">
            {proposal.lines.length} line{proposal.lines.length === 1 ? "" : "s"}
          </Text>
        </td>
        <td className="py-2 pr-4 text-right" />
        <td className="py-2 pr-4 text-right">
          <Text size="small" weight="plus">
            {currency(proposal.total_value)}
          </Text>
        </td>
        <td className="py-2 pr-4">{shortDate(proposal.order_by)}</td>
        <td className="py-2">{outcome && <OutcomeBadge outcome={outcome} />}</td>
      </tr>

      {proposal.lines.map((line) => {
        const key = `${proposal.proposal_id}:${line.inventory_item_id}`
        const isOpen = expanded.has(key)

        return (
          // A keyed Fragment, not `<>`: the shorthand cannot take a key, and
          // each iteration renders TWO rows, so React needs the key on the
          // wrapper or it reconciles the detail row against the wrong line.
          <Fragment key={key}>
            <tr
              className="border-ui-border-base hover:bg-ui-bg-base-hover cursor-pointer border-b"
              onClick={() => onToggleLine(key)}
            >
              <td className="py-2 pl-2 align-top">
                {isOpen ? <TriangleDownMini /> : <TriangleRightMini />}
              </td>
              <td className="py-2 pr-4">
                {line.purchase_order_id ? (
                  <div className="flex items-center gap-2">
                    <Text size="small" className="text-ui-fg-muted">
                      {line.item_label}
                    </Text>
                    <Link
                      to={`/purchase-orders/${line.purchase_order_id}`}
                      onClick={(event) => event.stopPropagation()}
                      className="text-ui-fg-interactive txt-small hover:underline"
                    >
                      review &amp; submit
                    </Link>
                  </div>
                ) : (
                  line.item_label
                )}
              </td>
              <td className="py-2 pr-4 text-right tabular-nums">{line.quantity}</td>
              <td className="py-2 pr-4 text-right tabular-nums">
                {currency(line.unit_price)}
              </td>
              <td className="py-2 pr-4 text-right tabular-nums">
                {currency(line.line_value)}
              </td>
              <td className="py-2 pr-4" />
              <td className="py-2">
                <div className="flex flex-wrap gap-1">
                  {line.purchase_order_id && (
                    <Badge size="2xsmall" color="orange">
                      Draft raised
                    </Badge>
                  )}
                  {line.reason_chips.map((chip) => (
                    <Badge
                      key={chip}
                      size="2xsmall"
                      color={chip.startsWith("overdue") ? "red" : "grey"}
                    >
                      {chip}
                    </Badge>
                  ))}
                </div>
              </td>
            </tr>

            {/* The full derivation, for the line that made someone stop. */}
            {isOpen && (
              <tr className="border-ui-border-base border-b">
                <td />
                <td colSpan={6} className="text-ui-fg-subtle py-2 pr-4">
                  <Text size="small">{line.justification}</Text>
                </td>
              </tr>
            )}
          </Fragment>
        )
      })}
    </>
  )
}

/** What happened to this basket once the buyer pressed Create. */
function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  if (outcome.status === "creating") {
    return (
      <div className="flex items-center gap-1">
        <Spinner className="animate-spin" />
        <Text size="small">Creating…</Text>
      </div>
    )
  }

  if (outcome.status === "created") {
    /*
     * Says DRAFT, deliberately.
     *
     * What this raises is a draft purchase order — it has not been submitted
     * to the vendor, and until it is, the engine keeps counting the stock as
     * not on order. A badge reading only "PO-2026-0004" invites the reading
     * that the buying is done, which is the one thing it is not.
     */
    return (
      <Link to={`/purchase-orders/${outcome.id}`}>
        <div className="flex flex-col gap-y-0.5">
          {/* Orange, matching Reorder Suggestions. Green reads as "done", and
              a draft nobody has submitted is the opposite of done. */}
          <Badge color="orange" size="2xsmall">
            Draft raised
          </Badge>
          <Text size="small" className="text-ui-fg-interactive hover:underline">
            review &amp; submit
          </Text>
        </div>
      </Link>
    )
  }

  return (
    <div className="flex flex-col">
      <Badge color="red" size="2xsmall">
        Failed
      </Badge>
      <Text size="small" className="text-ui-fg-error">
        {outcome.error}
      </Text>
    </div>
  )
}
