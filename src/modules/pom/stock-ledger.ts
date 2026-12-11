/**
 * Stock movement ledger (F4.1 §3.6, §5).
 *
 * The SOLE writer of `stock_movement`, and the only component that pairs a
 * movement with an inventory balance adjustment. Routing every stock change
 * through one place is what makes NFR-1 enforceable — "the ledger and the
 * balance never disagree" is only checkable if there is exactly one thing that
 * could break it.
 */

import { MedusaError } from "@medusajs/framework/utils"

import type { InventoryPort } from "./inventory-port"
import { MovementType, type MovementTypeValue } from "./models/stock-movement"

/** Movement types that REMOVE stock. Everything else adds. */
const NEGATIVE_TYPES: MovementTypeValue[] = [
  MovementType.INDENT_ISSUE,
  MovementType.TRANSFER_OUT,
  MovementType.WASTAGE,
]

/**
 * Types where a bare number is meaningless without an explanation. A receipt
 * explains itself — a document caused it. A hand-entered correction or a
 * write-off does not, and an unexplained one is indistinguishable from an error
 * six months later when someone is trying to trust this data.
 */
const REASON_REQUIRED_TYPES: MovementTypeValue[] = [
  MovementType.ADJUSTMENT,
  MovementType.WASTAGE,
]

export interface RecordMovementInput {
  inventory_item_id: string
  location_id: string
  /**
   * Magnitude for directional types (the sign is derived from `movement_type`),
   * or the signed delta for `adjustment`, which can go either way.
   */
  quantity: number
  movement_type: MovementTypeValue
  occurred_at: Date
  created_by: string
  reference_type?: string
  reference_id?: string
  unit_cost?: number
  reason?: string
}

interface MovementRepo {
  create(data: Record<string, unknown>): Promise<Record<string, unknown>>
  retrieve(id: string): Promise<Record<string, unknown> | undefined>
}

export interface StockLedgerDeps {
  repo: MovementRepo
  inventory: InventoryPort
}

/**
 * Resolve the stored sign from the movement type.
 *
 * `adjustment` is the one type that carries its own sign — a stock count can go
 * up or down — so its input is passed through. Everything else has a fixed
 * direction, which means a caller cannot accidentally record a receipt as a
 * negative by passing the wrong sign.
 */
function signedQuantity(
  type: MovementTypeValue,
  quantity: number
): number {
  if (type === MovementType.ADJUSTMENT) {
    return quantity
  }
  const magnitude = Math.abs(quantity)
  return NEGATIVE_TYPES.includes(type) ? -magnitude : magnitude
}

export class StockLedgerService {
  private readonly repo: MovementRepo
  private readonly inventory: InventoryPort

  constructor({ repo, inventory }: StockLedgerDeps) {
    this.repo = repo
    this.inventory = inventory
  }

  /**
   * Record one movement and apply the matching balance change.
   *
   * The balance is adjusted FIRST. If inventory rejects the change there is no
   * ledger row, so the two can never disagree — whereas writing the ledger
   * first would leave a phantom movement behind whenever inventory failed.
   *
   * @throws MedusaError INVALID_DATA when a reason is required and absent.
   */
  async record(input: RecordMovementInput): Promise<Record<string, unknown>> {
    const {
      movement_type,
      quantity,
      reason,
      inventory_item_id,
      location_id,
    } = input

    if (REASON_REQUIRED_TYPES.includes(movement_type) && !reason?.trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `A reason is required for a ${movement_type} movement`
      )
    }

    const signed = signedQuantity(movement_type, quantity)

    await this.inventory.adjustInventory({
      inventory_item_id,
      location_id,
      adjustment: signed,
    })

    return await this.repo.create({
      inventory_item_id,
      location_id,
      quantity: signed,
      movement_type,
      occurred_at: input.occurred_at,
      created_by: input.created_by,
      reference_type: input.reference_type ?? null,
      reference_id: input.reference_id ?? null,
      unit_cost: input.unit_cost ?? null,
      reason: reason ?? null,
      reverses_movement_id: null,
    })
  }

  /**
   * Reverse a movement by posting a compensating row (§6.4).
   *
   * Deliberately NOT an update or delete. The ledger records what was
   * attempted, so a rolled-back dispatch leaves two rows summing to zero rather
   * than no trace at all. Deleting would make the history untrustworthy as a
   * training set, which is the one thing it exists to be.
   */
  async reverse(
    movementId: string,
    reason: string
  ): Promise<Record<string, unknown>> {
    const original = await this.findMovement(movementId)

    const reversal = -Number(original.quantity)

    await this.inventory.adjustInventory({
      inventory_item_id: original.inventory_item_id as string,
      location_id: original.location_id as string,
      adjustment: reversal,
    })

    return await this.repo.create({
      inventory_item_id: original.inventory_item_id,
      location_id: original.location_id,
      quantity: reversal,
      movement_type: original.movement_type,
      occurred_at: new Date(),
      created_by: original.created_by,
      reference_type: original.reference_type ?? null,
      reference_id: original.reference_id ?? null,
      reason,
      reverses_movement_id: movementId,
    })
  }

  /**
   * Look up a movement to reverse. Split out so the repo contract stays
   * minimal — the ledger only ever creates and reads, never mutates.
   */
  private async findMovement(
    movementId: string
  ): Promise<Record<string, unknown>> {
    const found = await this.repo.retrieve(movementId)

    if (!found) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Stock movement ${movementId} not found`
      )
    }

    return found
  }
}
