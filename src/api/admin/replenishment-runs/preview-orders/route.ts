import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { z } from "zod"

import { getActorId } from "../../../../lib/actor"
import { sendZodError } from "../../../../lib/api-errors"
import { POM_MODULE } from "../../../../modules/pom"
import { DemandService } from "../../../../modules/pom/demand-service"
import { LocationType } from "../../../../modules/pom/models/location-profile"
import {
  MANUAL_RUN_HISTORY_DAYS,
  buildDraftOrders,
  explainOrder,
} from "../../../../modules/pom/replenishment-po-builder"
import { executeReplenishmentRun } from "../../../../modules/pom/replenishment-run-service"
import type POMService from "../../../../modules/pom/service"
import type { IInventoryService } from "@medusajs/framework/types"

/**
 * What the engine WOULD order, without ordering it (F5.1 FR-28).
 *
 * **Split from creation deliberately.** Raising every order and letting the
 * buyer delete the ones they disagree with means the system commits first and
 * asks afterwards — and a rejected purchase order still has a number, still
 * sits in the audit trail, and still has to be explained. Proposing costs
 * nothing and can be walked away from.
 *
 * The run itself IS persisted, because what the engine concluded is worth
 * keeping whether or not anyone acted on it.
 */

const PreviewSchema = z.object({
  location_id: z.string().optional(),
})

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = PreviewSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve<POMService>(POM_MODULE)
  const inventory = req.scope.resolve<IInventoryService>(Modules.INVENTORY)
  const actor = getActorId(req)

  const warehouses = parsed.data.location_id
    ? [{ stock_location_id: parsed.data.location_id }]
    : await pom.listLocationProfiles({
        location_type: LocationType.WAREHOUSE,
        is_active: true,
      })

  const items = await inventory.listInventoryItems({}, { take: 2000 })
  const labels = new Map(
    (items as { id: string; sku: string | null; title: string | null }[]).map(
      (item) => [item.id, item.sku ?? item.title ?? item.id]
    )
  )

  const vendors = await pom.listVendors({}, { take: 1000 })
  const vendorNames = new Map(
    (vendors as { id: string; name: string }[]).map((v) => [v.id, v.name])
  )

  const proposals: unknown[] = []
  const skipped: string[] = []
  const runIds: string[] = []

  /*
   * Open drafts by item, built once rather than per proposal.
   *
   * Restricted to DRAFT: a submitted order already reduces the position via
   * `ON_ORDER_STATUSES`, so the engine would not be proposing it at all. A
   * draft does not, which is exactly why it has to be said out loud here.
   */
  const draftByItem = new Map<string, string>()
  {
    const draftOrders = await pom.listPurchaseOrders({ status: "draft" })
    const draftIds = draftOrders.map((order) => order.id as string)
    if (draftIds.length) {
      const draftLines = await pom.listPurchaseOrderLineItems({
        purchase_order_id: draftIds,
      })
      for (const line of draftLines) {
        const itemId = String(line.inventory_item_id ?? "")
        if (itemId && !draftByItem.has(itemId)) {
          draftByItem.set(itemId, String(line.purchase_order_id))
        }
      }
    }
  }

  for (const warehouse of warehouses) {
    const locationId = warehouse.stock_location_id as string

    const run = await executeReplenishmentRun(
      {
        pom: pom,
        inventory: inventory,
        demand: new DemandService({ pom }),
      },
      {
        location_id: locationId,
        mode: "dry_run",
        triggered_by: actor,
        history_days: MANUAL_RUN_HISTORY_DAYS,
      }
    )

    runIds.push(run.run_id)

    if (run.status === "failed") {
      skipped.push(`${locationId}: the run failed, so nothing was proposed.`)
      continue
    }

    const { orders, skipped: notOrdered } = buildDraftOrders(
      run.suggestions,
      labels,
      MANUAL_RUN_HISTORY_DAYS
    )
    skipped.push(...notOrdered.map((entry) => entry.reason))

    for (const order of orders) {
      /*
       * An order already raised for these items, if there is one.
       *
       * The preview runs a FRESH replenishment run every time it is opened, so
       * a proposal carries no memory of having been acted on. Without this the
       * dialog offered to raise the same basket again the moment it was
       * reopened — and a buyer, seeing nothing to say otherwise, would.
       *
       * The durable record is `reorder_suggestion.purchase_order_id`, stamped
       * when the order was created. Read here so the answer survives the
       * dialog closing, a reload, and a different browser.
       */
      const orderedItemIds = order.lines.map((line) => line.inventory_item_id)

      // The stamped link, set when the order was raised FROM a suggestion.
      const alreadyOrdered = await pom.listReorderSuggestions({
        location_id: locationId,
        inventory_item_id: orderedItemIds,
      })
      const stampedOrderId = alreadyOrdered
        .map((suggestion) => suggestion.purchase_order_id)
        .find((id) => Boolean(id))

      /*
       * ...and any open draft covering these items, however it was raised.
       *
       * The stamp above exists only when the order came from a suggestion. An
       * order typed on the Purchase Orders page never touches one, so this
       * dialog went on proposing a basket a buyer had already ordered — while
       * Reorder Suggestions, which does check the lines, showed it as handled.
       *
       * **Resolved per LINE, not per basket.** One vendor's proposal can cover
       * several items, and those items can already sit on DIFFERENT orders —
       * Lay's on one draft and Fortune on another, both from Metro Foods. A
       * single id for the whole group named whichever matched first and
       * implied it covered the rest, so it greyed out lines that had no order
       * at all and pointed the review link at the wrong document.
       */
      const linesWithOrders = order.lines.map((line) => ({
        ...line,
        purchase_order_id: draftByItem.get(line.inventory_item_id) ?? null,
      }))

      // The basket-level id still answers "is any of this already ordered",
      // which is what the create guard needs; the per-line ids answer "which".
      const existingOrderId =
        stampedOrderId ??
        linesWithOrders.find((line) => line.purchase_order_id)
          ?.purchase_order_id

      proposals.push({
        // A stable handle the client sends back on approval. Vendor plus run
        // is enough: one basket per vendor per run, by construction.
        proposal_id: `${run.run_id}:${order.vendor_id}`,
        run_id: run.run_id,
        location_id: locationId,
        vendor_id: order.vendor_id,
        vendor_name: vendorNames.get(order.vendor_id) ?? order.vendor_id,
        summary: explainOrder(order),
        total_value: order.total_value,
        order_by: order.order_by,
        lines: linesWithOrders,
        /** Set when these items already have an order against them. */
        purchase_order_id: existingOrderId ? String(existingOrderId) : null,
      })
    }
  }

  res.json({
    history_days: MANUAL_RUN_HISTORY_DAYS,
    run_ids: runIds,
    proposals,
    skipped,
  })
}
