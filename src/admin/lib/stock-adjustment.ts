/**
 * Turn what a user says happened into what the ledger records.
 *
 * **This is separated from the drawer because the sign is the dangerous part.**
 * A wrong sign here writes a wrong balance AND a wrong ledger row, and since
 * `stock_movement` is append-only the mistake cannot be edited away — only
 * offset by a second row that now also needs explaining. The ledger already
 * derives direction from `movement_type`, so a caller that pre-signs a wastage
 * would have it negated twice and end up ADDING the stock it meant to write off.
 *
 * The three modes exist because they are three different things a person knows:
 * the number they counted, the change they are making, or the goods they lost.
 */

export type AdjustMode = "count" | "delta" | "wastage"

export interface AdjustmentInput {
  mode: AdjustMode
  /** Raw entry, as typed. Meaning depends on the mode. */
  quantity: number
  /** Current balance; `undefined` when the item is stocked nowhere here. */
  onHand: number | undefined
}

export interface AdjustmentPosting {
  /** Signed effect on the balance — for display and for the zero check. */
  delta: number
  /** The `quantity` field to send, which is NOT always the delta. */
  payloadQuantity: number
  movement_type: "adjustment" | "wastage"
}

/**
 * The effect on the balance, whichever way the user described it.
 *
 * A location with no level is treated as holding nothing, which is true — but
 * the caller should still distinguish the two, because a negative adjustment
 * against a missing level is refused by the server rather than allowed to go
 * negative.
 */
export function computeDelta({ mode, quantity, onHand }: AdjustmentInput): number {
  if (Number.isNaN(quantity)) {
    return 0
  }
  if (mode === "count") {
    return quantity - (onHand ?? 0)
  }
  if (mode === "wastage") {
    // Write-offs are losses by definition. Accepting a sign here would let a
    // typed minus mean "lose negative twelve", i.e. a gain.
    return -Math.abs(quantity)
  }
  return quantity
}

/**
 * Everything the POST needs, with the delta/payload distinction made explicit.
 *
 * `payloadQuantity` differs from `delta` for wastage only: the route takes a
 * magnitude there and applies the direction itself.
 */
export function buildPosting(input: AdjustmentInput): AdjustmentPosting {
  const delta = computeDelta(input)

  if (input.mode === "wastage") {
    return {
      delta,
      payloadQuantity: Math.abs(input.quantity) || 0,
      movement_type: "wastage",
    }
  }

  return { delta, payloadQuantity: delta, movement_type: "adjustment" }
}

/**
 * Why this posting cannot be made, or null if it can.
 *
 * Kept beside the arithmetic so the reason a button is refused and the number
 * it would have sent can never disagree.
 */
export function validatePosting(
  input: AdjustmentInput,
  reason: string
): string | null {
  if (!reason.trim()) {
    return "A reason is required — the ledger keeps it forever"
  }

  const { delta } = buildPosting(input)

  if (delta === 0) {
    return input.mode === "count"
      ? "The counted quantity already matches the balance — nothing to post"
      : "Enter a non-zero quantity"
  }

  // The server refuses this too; catching it here explains it in terms of what
  // the user did rather than as a rejected request.
  if (input.onHand === undefined && delta < 0) {
    return "This item is not stocked at this location, so nothing can be removed from it"
  }

  if (input.onHand !== undefined && input.onHand + delta < 0) {
    return `That would take the balance to ${input.onHand + delta}. Stock cannot go negative`
  }

  return null
}
