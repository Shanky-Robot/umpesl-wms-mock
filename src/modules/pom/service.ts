import { MedusaError, MedusaService } from "@medusajs/framework/utils";
import {
  PurchaseOrder,
  PurchaseOrderLineItem,
  PurchaseOrderDelivery,
  PurchaseOrderApproval,
  Contract,
  Vendor,
  LocationProfile,
  VendorItem,
  UserLocation,
  StockMovement,
  Indent,
  IndentLine,
  Grn,
  GrnLine,
  ReorderRule,
  VendorLeadTimeObservation,
  ItemProfile,
  ItemDailyDemand,
  DemandOverride,
  ReplenishmentRun,
  ReorderSuggestion,
  PackagingUnit,
  ProductPackaging,
  ProductPackagingPrice,
  PurchaseOrderStatus,
  LineItemStatus,
  ApprovalStatus,
  VendorStatus,
  VendorRiskLevel,
  IndentStatus,
  GrnStatus,
  type IndentStatusValue,
  type GrnStatusValue,
} from "./models";
import {
  assertApprovedQuantity,
  assertIndentTransition,
  assertReceiptQuantities,
  assertSinglePreferredVendor,
} from "./distribution-validation";
import {
  assertFactorMutable,
  assertLadderWithChange,
  assertSingleDefaultSalesUnit,
  type PersistedRung,
  type RungInput,
  type UnitCodes,
} from "./packaging-service";
import {
  CreateDeliveryInput,
  AmendmentInput,
  PurchaseOrderWithDetails,
  type ReorderVendor,
} from "./types";

class POMService extends MedusaService({
  PurchaseOrder,
  PurchaseOrderLineItem,
  PurchaseOrderDelivery,
  PurchaseOrderApproval,
  Contract,
  Vendor,
  // Distribution (F4.1)
  LocationProfile,
  VendorItem,
  UserLocation,
  StockMovement,
  Indent,
  IndentLine,
  Grn,
  GrnLine,
  ReorderRule,
  VendorLeadTimeObservation,
  ItemProfile,
  ItemDailyDemand,
  DemandOverride,
  ReplenishmentRun,
  ReorderSuggestion,
  // Packaging & tier pricing (F6.1)
  PackagingUnit,
  ProductPackaging,
  ProductPackagingPrice,
}) {
  // ── Packaging ladder (F6.1) ───────────────────────────────────────────────

  /**
   * A product's ladder, tier order, with unit codes resolved for messages.
   *
   * Inactive rungs are included: an order placed last month may reference a
   * unit that has since been withdrawn, and hiding it would make that line
   * unreadable.
   */
  async getPackagingLadder(inventoryItemId: string) {
    const rungs = await this.listProductPackagings(
      { inventory_item_id: inventoryItemId },
      { order: { tier: "ASC" } }
    )
    return rungs as unknown as PersistedRung[]
  }

  /**
   * Ladders for several items at once, tier order within each.
   *
   * One query, not one per item: a stock list needs the ladder for every row it
   * renders, and looping would turn a 25-row page into 25 round trips before
   * anything appears on screen.
   */
  async getPackagingLadders(inventoryItemIds: string[]) {
    if (inventoryItemIds.length === 0) {
      return [] as PersistedRung[]
    }
    const rungs = await this.listProductPackagings(
      { inventory_item_id: inventoryItemIds },
      { order: { tier: "ASC" } }
    )
    return rungs as unknown as PersistedRung[]
  }

  /** Unit codes keyed by id — for the messages the invariants produce. */
  private async unitCodes(unitIds: string[]): Promise<UnitCodes> {
    if (unitIds.length === 0) {
      return {}
    }
    const units = await this.listPackagingUnits({ id: unitIds })
    return Object.fromEntries(
      units.map((unit) => [unit.id as string, unit.code as string])
    )
  }

  /**
   * Add or change a rung, refusing anything that would leave the ladder invalid.
   *
   * The whole resulting ladder is validated rather than the incoming row: I2 and
   * I3 are properties of the set, and neither can be judged from one row alone.
   */
  async upsertPackagingRung(input: RungInput) {
    const existing = await this.getPackagingLadder(input.inventory_item_id)
    const codes = await this.unitCodes([
      ...existing.map((rung) => rung.packaging_unit_id),
      input.packaging_unit_id,
    ])

    const current = existing.find((rung) =>
      input.id
        ? rung.id === input.id
        : rung.packaging_unit_id === input.packaging_unit_id
    )

    if (current) {
      assertFactorMutable(
        current,
        input,
        await this.countPackagingReferences(current.id)
      )
    }
    assertSingleDefaultSalesUnit(existing, input)
    assertLadderWithChange(existing, { type: "upsert", row: input }, codes)

    return current
      ? await this.updateProductPackagings({ id: current.id, ...input })
      : await this.createProductPackagings(input)
  }

  /** Remove a rung, refusing the removal if it would break the ladder. */
  async removePackagingRung(id: string) {
    const [rung] = (await this.listProductPackagings({
      id,
    })) as unknown as PersistedRung[]
    if (!rung) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Rung not found")
    }

    const existing = await this.getPackagingLadder(rung.inventory_item_id)
    const codes = await this.unitCodes(
      existing.map((row) => row.packaging_unit_id)
    )
    assertLadderWithChange(existing, { type: "remove", id }, codes)

    // Prices are keyed on the rung, so they must go with it. Leaving them
    // behind produces rows that reference nothing — invisible to every screen,
    // and impossible to reason about later because the unit and factor that
    // gave the rate its meaning are gone.
    const prices = await this.listProductPackagingPrices({
      product_packaging_id: id,
    })
    if (prices.length > 0) {
      await this.deleteProductPackagingPrices(prices.map((price) => price.id))
    }

    return await this.deleteProductPackagings(id)
  }

  /**
   * How many priced records depend on this rung.
   *
   * Today only its own prices; once order lines snapshot a rung this must count
   * those too, which is why it is a method rather than an inline query — the
   * immutability rule reads it and does not care where the number comes from.
   */
  async countPackagingReferences(productPackagingId: string): Promise<number> {
    const prices = await this.listProductPackagingPrices({
      product_packaging_id: productPackagingId,
    })
    return prices.length
  }

  /**
   * Set a tier's rate explicitly, upserting on rung + segment.
   *
   * Writes go through here rather than straight from the route for the same
   * reason `upsertVendorItem` does: `rate`, `margin_pct` and `discount_pct` are
   * `bigNumber` columns that accept an exact decimal string at runtime, while
   * the generated types narrow them to `number`. Coercing through `Number` at
   * the call site would throw away the exactness the columns exist to preserve,
   * so the permissive input type is confined to one place.
   *
   * Anything written here was typed by a person, so `is_derived` is false by
   * definition — a derived rate is never stored, it is recomputed from tier 1
   * so that a change there keeps propagating.
   */
  async upsertPackagingPrice(input: {
    product_packaging_id: string
    segment_ref?: string | null
    [key: string]: unknown
  }) {
    const [existing] = await this.listProductPackagingPrices({
      product_packaging_id: input.product_packaging_id,
      segment_ref: input.segment_ref ?? null,
    })

    const payload = { ...input, is_derived: false }

    return existing
      ? await this.updateProductPackagingPrices({ id: existing.id, ...payload })
      : await this.createProductPackagingPrices(payload)
  }

  /** How many ladders reference a unit — gates deletion and code changes. */
  async countLaddersUsingUnit(packagingUnitId: string): Promise<number> {
    const rungs = await this.listProductPackagings({
      packaging_unit_id: packagingUnitId,
    })
    return rungs.length
  }

  // ── Distribution: sourcing ────────────────────────────────────────────────

  /**
   * Create or update an item↔vendor mapping, enforcing the single-preferred
   * invariant (FR-7, EC-7).
   *
   * The check runs here rather than as a partial unique index: the table is
   * soft-deleted, so a database constraint would have to exclude `deleted_at`
   * rows and is easy to get subtly wrong. Doing it in the service also lets the
   * conflict surface as a 409 with a message naming the clashing vendor.
   */
  async upsertVendorItem(input: {
    id?: string
    vendor_id: string
    inventory_item_id: string
    is_preferred?: boolean
    [key: string]: unknown
  }) {
    const existing = await this.listVendorItems({
      inventory_item_id: input.inventory_item_id,
    })

    assertSinglePreferredVendor({
      inventory_item_id: input.inventory_item_id,
      existing: existing.map((e) => ({
        vendor_id: e.vendor_id as string,
        is_preferred: Boolean(e.is_preferred),
      })),
      incoming: {
        vendor_id: input.vendor_id,
        is_preferred: Boolean(input.is_preferred),
      },
    })

    return input.id
      ? await this.updateVendorItems({ id: input.id, ...input })
      : await this.createVendorItems(input)
  }

  /**
   * Resolve the sourcing terms the reorder engine should use for an item:
   * the preferred mapping when one exists, else the cheapest active one.
   *
   * Returns null when nothing is mapped — the engine reports `no_vendor` rather
   * than skipping silently, so an unsourced item is visible (EC-4).
   */
  async getSourcingForItem(inventoryItemId: string) {
    const mappings = (
      await this.listVendorItems({ inventory_item_id: inventoryItemId })
    ).filter((m) => m.is_active)

    if (mappings.length === 0) {
      return null
    }

    return (
      mappings.find((m) => m.is_preferred) ??
      mappings.sort(
        (a, b) => Number(a.unit_price ?? 0) - Number(b.unit_price ?? 0)
      )[0]
    )
  }

  /**
   * Sourcing terms for the reorder engine, resolved to ONE vendor (FR-6).
   *
   * Returns null when nothing can be sourced, which the engine reports as
   * `no_vendor` rather than skipping — an unsourced item that silently vanishes
   * from the suggestions is the failure mode EC-4 exists to prevent.
   *
   * @param preferredVendorId Pins the choice when the rule names a vendor.
   */
  async getReorderVendorTerms(
    inventoryItemId: string,
    preferredVendorId?: string | null
  ): Promise<ReorderVendor | null> {
    const mapping = preferredVendorId
      ? (
          await this.listVendorItems({
            inventory_item_id: inventoryItemId,
            vendor_id: preferredVendorId,
          })
        ).filter((m) => m.is_active)[0]
      : await this.getSourcingForItem(inventoryItemId)

    if (!mapping) {
      return null
    }

    const vendor = await this.retrieveVendor(mapping.vendor_id as string)

    return {
      vendor_id: mapping.vendor_id as string,
      // The vendor default; the item-level override travels separately so the
      // engine can report WHICH one it used (`lead_time_source`).
      lead_time_days: Number(vendor?.lead_time_days ?? 0),
      min_order_quantity: Number(mapping.min_order_quantity ?? 1),
      order_multiple: Number(mapping.order_multiple ?? 1),
      item_lead_time_days:
        mapping.lead_time_days == null ? null : Number(mapping.lead_time_days),
    }
  }

  /**
   * {@link getReorderVendorTerms} for many items at once.
   *
   * The suggestion sweep evaluates every active rule, so the single-item form
   * would issue two queries per rule — 20k of them at the 10k rules §11 budgets
   * for. This resolves the whole set in two.
   *
   * @param preferredByItem Per-item vendor pin from the rule, when it has one.
   * @returns Terms keyed by `inventory_item_id`; absent when nothing is mapped.
   */
  async getReorderVendorTermsBatch(
    inventoryItemIds: string[],
    preferredByItem: Map<string, string | null> = new Map()
  ): Promise<Map<string, ReorderVendor>> {
    if (inventoryItemIds.length === 0) {
      return new Map()
    }

    const mappings = (
      await this.listVendorItems({ inventory_item_id: inventoryItemIds })
    ).filter((m) => m.is_active)

    const byItem = new Map<string, typeof mappings>()
    for (const mapping of mappings) {
      const itemId = mapping.inventory_item_id as string
      byItem.set(itemId, [...(byItem.get(itemId) ?? []), mapping])
    }

    const chosen = new Map<string, (typeof mappings)[number]>()
    for (const [itemId, candidates] of byItem) {
      const pinned = preferredByItem.get(itemId)
      const mapping = pinned
        ? candidates.find((c) => c.vendor_id === pinned)
        : // Same precedence as the single-item form: preferred, else cheapest.
          (candidates.find((c) => c.is_preferred) ??
          [...candidates].sort(
            (a, b) => Number(a.unit_price ?? 0) - Number(b.unit_price ?? 0)
          )[0])

      if (mapping) {
        chosen.set(itemId, mapping)
      }
    }

    const vendors = await this.listVendors({
      id: [...new Set([...chosen.values()].map((m) => m.vendor_id as string))],
    })
    const leadTimeByVendor = new Map(
      vendors.map((v) => [v.id as string, Number(v.lead_time_days ?? 0)])
    )

    return new Map(
      [...chosen].map(([itemId, mapping]) => [
        itemId,
        {
          vendor_id: mapping.vendor_id as string,
          lead_time_days: leadTimeByVendor.get(mapping.vendor_id as string) ?? 0,
          min_order_quantity: Number(mapping.min_order_quantity ?? 1),
          order_multiple: Number(mapping.order_multiple ?? 1),
          item_lead_time_days:
            mapping.lead_time_days == null
              ? null
              : Number(mapping.lead_time_days),
        },
      ])
    )
  }

  // ── Distribution: locations ───────────────────────────────────────────────

  /**
   * Locations a user may act on (SC-1). An empty result denies everything
   * location-scoped, which is the safe default — but it also means seeding
   * assignments is part of go-live, not an afterthought.
   */
  async getUserLocationIds(userId: string): Promise<string[]> {
    const rows = await this.listUserLocations({ user_id: userId })
    return rows.map((r) => r.stock_location_id as string)
  }

  /** Profiles for a set of Medusa stock-location ids, keyed by that id. */
  async getLocationProfiles(stockLocationIds: string[]) {
    const rows = await this.listLocationProfiles({
      stock_location_id: stockLocationIds,
    })
    return new Map(rows.map((r) => [r.stock_location_id as string, r]))
  }

  // ── Distribution: indents ─────────────────────────────────────────────────

  /**
   * Create an indent with its lines in one call (FR-11).
   *
   * `quantity_approved` is left unset: an indent starts as a request, and
   * pre-filling the approved quantity would make the warehouse's decision look
   * as if it had already been made.
   */
  async createIndentWithLines(input: {
    store_location_id: string
    warehouse_location_id: string
    requested_by: string
    requested_date?: Date
    required_by_date?: Date | null
    notes?: string | null
    lines: {
      inventory_item_id: string
      quantity_requested: number
      uom?: string
      notes?: string | null
    }[]
  }) {
    const indent = await this.createIndents({
      indent_number: await this.generateIndentNumber(),
      store_location_id: input.store_location_id,
      warehouse_location_id: input.warehouse_location_id,
      status: IndentStatus.DRAFT,
      requested_date: input.requested_date ?? new Date(),
      required_by_date: input.required_by_date ?? null,
      requested_by: input.requested_by,
      notes: input.notes ?? null,
    })

    const created = Array.isArray(indent) ? indent[0] : indent

    await this.createIndentLines(
      input.lines.map((line) => ({
        indent_id: created.id,
        inventory_item_id: line.inventory_item_id,
        quantity_requested: line.quantity_requested,
        uom: line.uom ?? "EA",
        notes: line.notes ?? null,
      }))
    )

    return created
  }

  /**
   * Move an indent to a new status, refusing illegal transitions (FR-12).
   *
   * The guard lives here rather than in the route so every caller — routes,
   * workflows, future schedulers — goes through the same rules.
   */
  async updateIndentStatus(indentId: string, status: IndentStatusValue) {
    const indent = await this.retrieveIndent(indentId)
    assertIndentTransition(indent.status as IndentStatusValue, status)
    return await this.updateIndents({ id: indentId, status })
  }

  /**
   * Put an indent back to a status it previously held, WITHOUT the transition
   * guard.
   *
   * Exists solely for workflow compensation. Rolling `fulfilled` back to
   * `approved` is not a legal forward transition — and must not become one —
   * but a failed dispatch has to leave the indent where it started, so the
   * unwind needs a door the normal flow does not have.
   */
  async restoreIndentStatus(indentId: string, status: IndentStatusValue) {
    return await this.updateIndents({ id: indentId, status })
  }

  /**
   * Record the warehouse's approval decision on an indent's lines (FR-13).
   *
   * An approved quantity above what was requested is rejected — the warehouse
   * cannot push more than the store asked for through the approval path; that
   * is what a warehouse push (FR-18) is for.
   */
  async approveIndentLines(
    indentId: string,
    decisions: { inventory_item_id: string; quantity_approved: number }[],
    approvedBy: string
  ) {
    const lines = await this.listIndentLines({ indent_id: indentId })
    const byItem = new Map(
      lines.map((line) => [line.inventory_item_id as string, line])
    )

    const updates: { id: string; quantity_approved: number }[] = []

    for (const decision of decisions) {
      const line = byItem.get(decision.inventory_item_id)
      if (!line) {
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          `Item ${decision.inventory_item_id} is not on indent ${indentId}`
        )
      }
      assertApprovedQuantity({
        requested: Number(line.quantity_requested),
        approved: decision.quantity_approved,
      })
      updates.push({
        id: line.id as string,
        quantity_approved: decision.quantity_approved,
      })
    }

    await this.updateIndentLines(updates)

    await this.updateIndentStatus(indentId, IndentStatus.APPROVED)

    return await this.updateIndents({
      id: indentId,
      approved_by: approvedBy,
      approved_at: new Date(),
    })
  }

  // ── Distribution: GRNs ────────────────────────────────────────────────────

  /**
   * Create a dispatch note and its lines. Called from the dispatch workflow,
   * which owns the compensating delete.
   */
  async createGrn(input: {
    indent_id?: string | null
    from_location_id: string
    to_location_id: string
    status?: GrnStatusValue
    dispatched_at?: Date
    dispatched_by: string
    vehicle_ref?: string | null
    notes?: string | null
    lines: {
      inventory_item_id: string
      quantity_dispatched: number
      indent_line_id?: string
      uom?: string
    }[]
  }) {
    const grn = await this.createGrns({
      grn_number: await this.generateGrnNumber(),
      indent_id: input.indent_id ?? null,
      from_location_id: input.from_location_id,
      to_location_id: input.to_location_id,
      status: input.status ?? GrnStatus.DISPATCHED,
      dispatched_at: input.dispatched_at ?? new Date(),
      dispatched_by: input.dispatched_by,
      vehicle_ref: input.vehicle_ref ?? null,
      notes: input.notes ?? null,
    })

    const created = Array.isArray(grn) ? grn[0] : grn

    await this.createGrnLines(
      input.lines.map((line) => ({
        grn_id: created.id,
        indent_line_id: line.indent_line_id ?? null,
        inventory_item_id: line.inventory_item_id,
        quantity_dispatched: line.quantity_dispatched,
        uom: line.uom ?? "EA",
      }))
    )

    return created
  }

  /** Remove a GRN and its lines — the compensation for {@link createGrn}. */
  async deleteGrn(grnId: string) {
    const lines = await this.listGrnLines({ grn_id: grnId })
    if (lines.length) {
      await this.deleteGrnLines(lines.map((line) => line.id as string))
    }
    return await this.deleteGrns(grnId)
  }

  /**
   * Write received quantities onto a GRN's lines (FR-17).
   *
   * A line whose received quantity differs from what was dispatched must carry
   * a reason; the discrepancy is the whole point of receiving separately from
   * dispatching, and an unexplained one is indistinguishable from a typo.
   */
  async recordGrnReceipt(
    grnId: string,
    receipts: {
      inventory_item_id: string
      quantity_received: number
      variance_reason?: string
    }[],
    receivedBy: string
  ) {
    const lines = await this.listGrnLines({ grn_id: grnId })
    const byItem = new Map(
      lines.map((line) => [line.inventory_item_id as string, line])
    )

    const updates: {
      id: string
      quantity_received: number
      variance_reason: string | null
    }[] = []
    let anyShort = false

    for (const receipt of receipts) {
      const line = byItem.get(receipt.inventory_item_id)
      if (!line) {
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          `Item ${receipt.inventory_item_id} was not dispatched on GRN ${grnId}`
        )
      }

      assertReceiptQuantities({
        expected: Number(line.quantity_dispatched),
        actual: receipt.quantity_received,
        reason: receipt.variance_reason,
      })

      if (receipt.quantity_received < Number(line.quantity_dispatched)) {
        anyShort = true
      }

      updates.push({
        id: line.id as string,
        quantity_received: receipt.quantity_received,
        variance_reason: receipt.variance_reason ?? null,
      })
    }

    await this.updateGrnLines(updates)

    return await this.updateGrns({
      id: grnId,
      status: anyShort ? GrnStatus.PARTIALLY_RECEIVED : GrnStatus.RECEIVED,
      received_at: new Date(),
      received_by: receivedBy,
    })
  }

  /** Undo {@link recordGrnReceipt} — the receive workflow's compensation. */
  async revertGrnReceipt(grnId: string) {
    const lines = await this.listGrnLines({ grn_id: grnId })

    if (lines.length) {
      await this.updateGrnLines(
        lines.map((line) => ({
          id: line.id as string,
          quantity_received: 0,
          variance_reason: null,
        }))
      )
    }

    return await this.updateGrns({
      id: grnId,
      status: GrnStatus.DISPATCHED,
      received_at: null,
      received_by: null,
    })
  }

  /** `IND-YYYY-NNNN`, mirroring {@link generatePONumber}. */
  async generateIndentNumber(): Promise<string> {
    return await this.generateDocumentNumber(
      `IND-${new Date().getFullYear()}-`,
      (prefix) => this.listIndents({ indent_number: { $like: `${prefix}%` } }),
      (row) => row.indent_number as string
    )
  }

  /** `GRN-YYYY-NNNN`, mirroring {@link generatePONumber}. */
  async generateGrnNumber(): Promise<string> {
    return await this.generateDocumentNumber(
      `GRN-${new Date().getFullYear()}-`,
      (prefix) => this.listGrns({ grn_number: { $like: `${prefix}%` } }),
      (row) => row.grn_number as string
    )
  }

  /**
   * Shared sequence logic for human-readable document numbers.
   *
   * Scans existing numbers rather than keeping a counter table, matching how PO
   * numbers already work — a second mechanism would be one more thing to keep
   * in sync for no gain at this volume.
   */
  private async generateDocumentNumber<T>(
    prefix: string,
    list: (prefix: string) => Promise<T[]>,
    read: (row: T) => string
  ): Promise<string> {
    const rows = await list(prefix)

    const highest = rows.reduce((max, row) => {
      const sequence = Number.parseInt(read(row).replace(prefix, ""), 10)
      return Number.isNaN(sequence) ? max : Math.max(max, sequence)
    }, 0)

    return `${prefix}${String(highest + 1).padStart(4, "0")}`
  }

  /**
   * Generate a unique PO number in format PO-YYYY-NNNN
   */
  async generatePONumber(): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `PO-${year}-`;

    // Find the highest PO number for this year
    const existingPOs = await this.listPurchaseOrders(
      {
        po_number: {
          $like: `${prefix}%`,
        },
      },
      {
        order: {
          po_number: "DESC",
        },
        take: 1,
      },
    );

    let nextNumber = 1;
    if (existingPOs.length > 0) {
      const lastPO = existingPOs[0];
      const lastNumber = parseInt(lastPO.po_number.replace(prefix, ""), 10);
      nextNumber = lastNumber + 1;
    }

    return `${prefix}${String(nextNumber).padStart(4, "0")}`;
  }

  /**
   * Generate a unique Contract number in format CON-YYYY-NNNN
   */
  async generateContractNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `CON-${year}-`;

    const existingContracts = await this.listContracts(
      {
        contract_number: {
          $like: `${prefix}%`,
        },
      },
      {
        order: {
          contract_number: "DESC",
        },
        take: 1,
      },
    );

    let nextNumber = 1;
    if (existingContracts.length > 0) {
      const lastContract = existingContracts[0];
      const lastNumber = parseInt(
        lastContract.contract_number.replace(prefix, ""),
        10,
      );
      nextNumber = lastNumber + 1;
    }

    return `${prefix}${String(nextNumber).padStart(4, "0")}`;
  }

  /**
   * Submit a PO for approval
   */
  async submitForApproval(poId: string, submitterId: string) {
    const po = await this.retrievePurchaseOrder(poId);

    if (po.status !== PurchaseOrderStatus.DRAFT) {
      throw new Error(
        `Cannot submit PO with status ${po.status}. Only draft POs can be submitted.`,
      );
    }

    if (po.created_by !== submitterId) {
      throw new Error("Only the PO creator can submit it for approval.");
    }

    // Create approval request
    await this.createPurchaseOrderApprovals({
      purchase_order_id: poId,
      approver_id: "", // To be determined by approval workflow
      approval_level: 1,
      status: ApprovalStatus.PENDING,
    });

    // Update PO status
    const updated = await this.updatePurchaseOrders({
      selector: { id: poId },
      data: { status: PurchaseOrderStatus.SUBMITTED },
    });

    return updated[0];
  }

  /**
   * Process PO approval (approve or reject)
   */
  async processPOApproval(
    poId: string,
    approverId: string,
    decision: "approved" | "rejected",
    comments?: string,
  ) {
    const po = await this.retrievePurchaseOrder(poId);

    if (po.status !== PurchaseOrderStatus.SUBMITTED) {
      throw new Error(
        `Cannot approve/reject PO with status ${po.status}. PO must be in submitted status.`,
      );
    }

    // Find pending approval for this approver
    const approvals = await this.listPurchaseOrderApprovals({
      purchase_order_id: poId,
      status: ApprovalStatus.PENDING,
    });

    if (approvals.length === 0) {
      throw new Error("No pending approval found for this PO.");
    }

    // Update approval record
    await this.updatePurchaseOrderApprovals({
      selector: { id: approvals[0].id },
      data: {
        approver_id: approverId,
        status: decision,
        comments,
        approved_at: new Date(),
      },
    });

    // Update PO status based on decision
    const newStatus =
      decision === "approved"
        ? PurchaseOrderStatus.APPROVED
        : PurchaseOrderStatus.DRAFT;

    const updateData: Record<string, unknown> = {
      status: newStatus,
    };

    if (decision === "approved") {
      updateData.approved_by = approverId;
      updateData.approved_at = new Date();
    }

    const updated = await this.updatePurchaseOrders({
      selector: { id: poId },
      data: updateData,
    });

    return updated[0];
  }

  /**
   * Record a delivery for a line item
   */
  async recordDelivery(input: CreateDeliveryInput) {
    const po = await this.retrievePurchaseOrder(input.purchase_order_id);

    if (
      !([
        PurchaseOrderStatus.APPROVED,
        PurchaseOrderStatus.IN_PROGRESS,
        PurchaseOrderStatus.PARTIALLY_DELIVERED,
      ] as string[]).includes(po.status)
    ) {
      throw new Error(
        `Cannot record delivery for PO with status ${po.status}. PO must be approved or in progress.`,
      );
    }

    const lineItem = await this.retrievePurchaseOrderLineItem(
      input.line_item_id,
    );

    // Create delivery record
    const delivery = await this.createPurchaseOrderDeliveries({
      purchase_order_id: input.purchase_order_id,
      line_item_id: input.line_item_id,
      delivery_date: input.delivery_date,
      quantity_delivered: input.quantity_delivered,
      received_by: input.received_by,
      delivery_note_number: input.delivery_note_number,
      quality_check_status: input.quality_check_status || "pending",
      quality_check_notes: input.quality_check_notes,
      notes: input.notes,
      metadata: input.metadata,
    });

    // Update line item received quantity
    const newQuantityReceived =
      Number(lineItem.quantity_received) + input.quantity_delivered;
    const lineItemStatus =
      newQuantityReceived >= Number(lineItem.quantity_ordered)
        ? LineItemStatus.RECEIVED
        : LineItemStatus.PARTIALLY_RECEIVED;

    await this.updatePurchaseOrderLineItems({
      selector: { id: input.line_item_id },
      data: {
        quantity_received: newQuantityReceived,
        status: lineItemStatus,
        actual_delivery_date:
          lineItemStatus === LineItemStatus.RECEIVED
            ? input.delivery_date
            : null,
      },
    });

    // Update PO status based on all line items
    await this.updatePODeliveryStatus(input.purchase_order_id);

    return delivery;
  }

  /**
   * Update PO status based on line item delivery status
   */
  private async updatePODeliveryStatus(poId: string): Promise<void> {
    const lineItems = await this.listPurchaseOrderLineItems({
      purchase_order_id: poId,
      status: { $ne: LineItemStatus.CANCELLED },
    });

    const allReceived = lineItems.every(
      (item) => item.status === LineItemStatus.RECEIVED,
    );
    const someReceived = lineItems.some(
      (item) =>
        item.status === LineItemStatus.RECEIVED ||
        item.status === LineItemStatus.PARTIALLY_RECEIVED,
    );

    let newStatus: (typeof PurchaseOrderStatus)[keyof typeof PurchaseOrderStatus];
    if (allReceived) {
      newStatus = PurchaseOrderStatus.DELIVERED;
    } else if (someReceived) {
      newStatus = PurchaseOrderStatus.PARTIALLY_DELIVERED;
    } else {
      newStatus = PurchaseOrderStatus.IN_PROGRESS;
    }

    await this.updatePurchaseOrders({
      selector: { id: poId },
      data: {
        status: newStatus,
        actual_delivery_date: allReceived ? new Date() : null,
      },
    });
  }

  /**
   * Create an amendment to an existing PO
   */
  async createAmendment(
    poId: string,
    changes: AmendmentInput,
    amendedBy: string,
  ) {
    const originalPO = await this.retrievePurchaseOrder(poId);

    if (
      !([PurchaseOrderStatus.APPROVED, PurchaseOrderStatus.IN_PROGRESS] as string[]).includes(
        originalPO.status,
      )
    ) {
      throw new Error(
        `Cannot amend PO with status ${originalPO.status}. PO must be approved or in progress.`,
      );
    }

    // Generate new PO number for amendment
    const newPoNumber = await this.generatePONumber();
    const newVersion = Number(originalPO.version) + 1;

    // Create new PO as amendment
    const amendedPO = await this.createPurchaseOrders({
      po_number: newPoNumber,
      vendor_id: originalPO.vendor_id,
      status: PurchaseOrderStatus.DRAFT,
      order_date: originalPO.order_date,
      expected_delivery_date:
        changes.expected_delivery_date || originalPO.expected_delivery_date,
      currency: originalPO.currency,
      payment_terms: changes.payment_terms || originalPO.payment_terms,
      shipping_address: changes.shipping_address || originalPO.shipping_address,
      billing_address: originalPO.billing_address,
      notes: changes.notes || originalPO.notes,
      created_by: amendedBy,
      version: newVersion,
      parent_po_id: poId,
      contract_id: originalPO.contract_id,
      metadata: originalPO.metadata,
    });

    // Copy line items if not modified
    const existingLineItems = await this.listPurchaseOrderLineItems({
      purchase_order_id: poId,
    });

    for (const item of existingLineItems) {
      const lineItemChange = changes.line_items?.find(
        (li) => li.id === item.id,
      );

      if (lineItemChange?.action === "remove") {
        continue;
      }

      const itemData =
        lineItemChange?.action === "update" && lineItemChange.data
          ? { ...item, ...lineItemChange.data }
          : item;

      await this.createPurchaseOrderLineItems({
        purchase_order_id: amendedPO.id,
        part_id: itemData.part_id,
        description: itemData.description,
        quantity_ordered: itemData.quantity_ordered,
        unit_of_measure: itemData.unit_of_measure,
        unit_price: itemData.unit_price,
        total_price:
          Number(itemData.quantity_ordered) * Number(itemData.unit_price),
        expected_delivery_date: itemData.expected_delivery_date,
        notes: itemData.notes,
        metadata: itemData.metadata,
      });
    }

    // Add new line items
    const newLineItems = changes.line_items?.filter(
      (li) => li.action === "add",
    );
    if (newLineItems) {
      for (const newItem of newLineItems) {
        if (newItem.data) {
          await this.createPurchaseOrderLineItems({
            purchase_order_id: amendedPO.id,
            part_id: newItem.data.part_id,
            description: newItem.data.description || "",
            quantity_ordered: newItem.data.quantity_ordered || 0,
            unit_of_measure: newItem.data.unit_of_measure || "EA",
            unit_price: newItem.data.unit_price || 0,
            total_price:
              (newItem.data.quantity_ordered || 0) *
              (newItem.data.unit_price || 0),
            expected_delivery_date: newItem.data.expected_delivery_date,
            notes: newItem.data.notes,
            metadata: newItem.data.metadata,
          });
        }
      }
    }

    // Recalculate totals
    await this.recalculateTotals(amendedPO.id);

    return amendedPO;
  }

  /**
   * Cancel a PO
   */
  async cancelPO(
    poId: string,
    reason: string,
    cancelledBy: string,
  ) {
    const po = await this.retrievePurchaseOrder(poId);

    if (
      ([
        PurchaseOrderStatus.DELIVERED,
        PurchaseOrderStatus.CLOSED,
        PurchaseOrderStatus.CANCELLED,
      ] as string[]).includes(po.status)
    ) {
      throw new Error(
        `Cannot cancel PO with status ${po.status}. PO is already ${po.status}.`,
      );
    }

    // Cancel all pending line items
    await this.updatePurchaseOrderLineItems({
      selector: {
        purchase_order_id: poId,
        status: {
          $in: [LineItemStatus.PENDING, LineItemStatus.PARTIALLY_RECEIVED],
        },
      },
      data: { status: LineItemStatus.CANCELLED },
    });

    // Update PO status
    const updated = await this.updatePurchaseOrders({
      selector: { id: poId },
      data: {
        status: PurchaseOrderStatus.CANCELLED,
        cancelled_at: new Date(),
        cancellation_reason: reason,
        metadata: {
          ...((po.metadata as Record<string, unknown>) || {}),
          cancelled_by: cancelledBy,
        },
      },
    });

    return updated[0];
  }

  /**
   * Get PO with all related data
   */
  async getPOWithDetails(poId: string): Promise<PurchaseOrderWithDetails> {
    const po = await this.retrievePurchaseOrder(poId);

    const [lineItems, deliveries, approvals] = await Promise.all([
      this.listPurchaseOrderLineItems({
        purchase_order_id: poId,
      }),
      this.listPurchaseOrderDeliveries({
        purchase_order_id: poId,
      }),
      this.listPurchaseOrderApprovals({
        purchase_order_id: poId,
      }),
    ]);

    const contract = po.contract_id
      ? await this.retrieveContract(po.contract_id)
      : null;

    return {
      ...po,
      line_items: lineItems,
      deliveries,
      approvals,
      contract,
    } as PurchaseOrderWithDetails;
  }

  /**
   * Recalculate PO totals from line items
   */
  async recalculateTotals(poId: string) {
    const lineItems = await this.listPurchaseOrderLineItems({
      purchase_order_id: poId,
      status: { $ne: LineItemStatus.CANCELLED },
    });

    const totalAmount = lineItems.reduce(
      (sum, item) => sum + Number(item.total_price),
      0,
    );

    const updated = await this.updatePurchaseOrders({
      selector: { id: poId },
      data: { total_amount: totalAmount },
    });

    return updated[0];
  }

  // ==================== VENDOR METHODS ====================

  /**
   * Generate a unique Vendor code in format VEN-NNNN
   */
  async generateVendorCode(): Promise<string> {
    const prefix = "VEN-";

    const existingVendors = await this.listVendors(
      {
        vendor_code: {
          $like: `${prefix}%`,
        },
      },
      {
        order: {
          vendor_code: "DESC",
        },
        take: 1,
      },
    );

    let nextNumber = 1;
    if (existingVendors.length > 0) {
      const lastVendor = existingVendors[0];
      const lastNumber = parseInt(
        lastVendor.vendor_code.replace(prefix, ""),
        10,
      );
      nextNumber = lastNumber + 1;
    }

    return `${prefix}${String(nextNumber).padStart(4, "0")}`;
  }

  /**
   * Record a vendor's risk assessment.
   *
   * The only way `risk_level` changes: the general vendor edit ignores it,
   * so whoever may edit a vendor cannot downgrade it past the activation
   * gate. Records who assessed it and when, which also feeds the
   * segregation-of-duties rule that stops the assessor activating it.
   *
   * @param vendorId - The vendor.
   * @param riskLevel - `low`, `medium` or `high`.
   * @param reason - Why; required, so the rating can be defended later.
   * @param assessedBy - The acting user.
   */
  async setVendorRisk(
    vendorId: string,
    riskLevel: (typeof VendorRiskLevel)[keyof typeof VendorRiskLevel],
    reason: string,
    assessedBy: string,
  ) {
    if (!Object.values(VendorRiskLevel).includes(riskLevel)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Unknown risk level "${riskLevel}"`,
      );
    }
    if (!reason.trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "A reason is required for a risk assessment",
      );
    }
    await this.retrieveVendor(vendorId);

    const updated = await this.updateVendors({
      selector: { id: vendorId },
      data: {
        risk_level: riskLevel,
        risk_reason: reason.trim(),
        risk_assessed_by: assessedBy,
        risk_assessed_at: new Date(),
      },
    });

    return updated[0];
  }

  /**
   * Activate a vendor
   */
  async activateVendor(vendorId: string) {
    const vendor = await this.retrieveVendor(vendorId);

    if (vendor.status === VendorStatus.BLACKLISTED) {
      throw new Error(
        "Cannot activate a blacklisted vendor. Remove from blacklist first.",
      );
    }

    const updated = await this.updateVendors({
      selector: { id: vendorId },
      data: { status: VendorStatus.ACTIVE },
    });

    return updated[0];
  }

  /**
   * Deactivate a vendor
   */
  async deactivateVendor(vendorId: string) {
    const updated = await this.updateVendors({
      selector: { id: vendorId },
      data: { status: VendorStatus.INACTIVE },
    });

    return updated[0];
  }

  /**
   * Blacklist a vendor
   */
  async blacklistVendor(vendorId: string, reason: string) {
    const updated = await this.updateVendors({
      selector: { id: vendorId },
      data: {
        status: VendorStatus.BLACKLISTED,
        blacklist_reason: reason,
        blacklisted_at: new Date(),
      },
    });

    return updated[0];
  }

  /**
   * Remove vendor from blacklist
   */
  async removeFromBlacklist(vendorId: string) {
    const updated = await this.updateVendors({
      selector: { id: vendorId },
      data: {
        status: VendorStatus.INACTIVE,
        blacklist_reason: null,
        blacklisted_at: null,
      },
    });

    return updated[0];
  }

  /**
   * Validate GST number format (India)
   * Format: 22AAAAA0000A1Z5
   */
  validateGSTNumber(gstNumber: string): boolean {
    if (!gstNumber) return true; // nullable field
    const gstPattern =
      /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    return gstPattern.test(gstNumber.toUpperCase());
  }

  /**
   * Validate PAN number format (India)
   * Format: AAAAA0000A
   */
  validatePANNumber(panNumber: string): boolean {
    if (!panNumber) return true; // nullable field
    const panPattern = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
    return panPattern.test(panNumber.toUpperCase());
  }

  /**
   * Update vendor rating based on performance
   */
  async updateVendorRating(vendorId: string, rating: number) {
    if (rating < 1 || rating > 5) {
      throw new Error("Rating must be between 1 and 5");
    }

    const updated = await this.updateVendors({
      selector: { id: vendorId },
      data: { rating },
    });

    return updated[0];
  }

  /**
   * Update vendor performance metrics after PO completion
   */
  async updateVendorPerformanceMetrics(
    vendorId: string,
    orderValue: number,
    wasOnTime: boolean,
  ) {
    const vendor = await this.retrieveVendor(vendorId);

    const newTotalOrders = Number(vendor.total_orders) + 1;
    const newTotalOrderValue = Number(vendor.total_order_value) + orderValue;

    // Calculate new on-time delivery rate
    const previousOnTimeCount = vendor.on_time_delivery_rate
      ? Math.round(
          (Number(vendor.on_time_delivery_rate) / 100) *
            Number(vendor.total_orders),
        )
      : 0;
    const newOnTimeCount = previousOnTimeCount + (wasOnTime ? 1 : 0);
    const newOnTimeRate = (newOnTimeCount / newTotalOrders) * 100;

    const updated = await this.updateVendors({
      selector: { id: vendorId },
      data: {
        total_orders: newTotalOrders,
        total_order_value: newTotalOrderValue,
        on_time_delivery_rate: Math.round(newOnTimeRate * 100) / 100,
      },
    });

    return updated[0];
  }

  /**
   * Get active vendors for dropdown/selection
   */
  async getActiveVendors() {
    return this.listVendors(
      { status: VendorStatus.ACTIVE },
      { order: { name: "ASC" } },
    );
  }

  /**
   * Get vendor with PO history
   */
  async getVendorWithPOHistory(vendorId: string) {
    const vendor = await this.retrieveVendor(vendorId);

    const [purchaseOrders, contracts] = await Promise.all([
      this.listPurchaseOrders(
        { vendor_id: vendorId },
        { order: { created_at: "DESC" }, take: 50 },
      ),
      this.listContracts(
        { vendor_id: vendorId },
        { order: { start_date: "DESC" } },
      ),
    ]);

    return {
      vendor,
      purchase_orders: purchaseOrders,
      contracts,
    };
  }
}

export default POMService;
