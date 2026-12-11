import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import { advisePackaging } from "../../../modules/pom/packaging-advice"
import type { TierPrice } from "../../../modules/pom/packaging-pricing"
import type { PackagingRung } from "../../../modules/pom/packaging"

/**
 * Turn a requested quantity into the order lines it actually becomes (F6.1 S7).
 *
 * 30 bottles against a ladder of bottles and cases-of-24 is **two lines** — one
 * case and six loose bottles — plus the rounding alternatives. The split is
 * returned as separate lines rather than one line with a breakdown, because
 * that is what the order will contain and a preview that differs in shape from
 * the result is a preview that misleads.
 *
 * **Gated by `product_packaging_price`** for the same reason the resolve preview
 * is: this returns money, and an ungated pricing endpoint is a side channel
 * around the field permissions on the stored rate.
 */

const LinesSchema = z.object({
  inventory_item_id: z.string().min(1),
  /** In the requested unit, not base units. */
  quantity: z.number().int().positive(),
  /**
   * Optional. Omitted means "in the item's base unit", which is how a buyer
   * asks — they want 100 packets and leave the packing to the ladder. The
   * sell-side caller names a unit explicitly.
   */
  packaging_unit_id: z.string().min(1).optional(),
  /**
   * Optional. Without them the split and the rounding options are still exact —
   * they depend only on rates — but there is no floor to compare against, so
   * `msp` and `band` are omitted from the response rather than guessed at.
   */
  cost_per_base_unit: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v === undefined ? undefined : String(v))),
  mrp_per_base_unit: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v === undefined ? undefined : String(v))),
  segment_ref: z.string().optional(),
})

/**
 * @route POST /admin/packaging-lines
 * @description Split a quantity into whole packs and offer rounding.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = LinesSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  const pom = req.scope.resolve(POM_MODULE)
  const ladder = await pom.getPackagingLadder(body.inventory_item_id)

  if (ladder.length === 0) {
    return res
      .status(422)
      .json({ lines: null, failure: "no_ladder" })
  }

  const units = await pom.listPackagingUnits({
    id: ladder.map((rung) => rung.packaging_unit_id),
  })
  const codes = new Map(units.map((u) => [u.id as string, u.code as string]))

  const rungs: PackagingRung[] = ladder.map((rung) => ({
    packaging_unit_id: rung.packaging_unit_id,
    unit_code: codes.get(rung.packaging_unit_id) ?? rung.packaging_unit_id,
    tier: rung.tier,
    conversion_factor: rung.conversion_factor,
  }))

  const requested = body.packaging_unit_id
    ? rungs.find((rung) => rung.packaging_unit_id === body.packaging_unit_id)
    : rungs.find((rung) => rung.conversion_factor === 1)
  if (!requested) {
    return res.status(422).json({ lines: null, failure: "unmapped_unit" })
  }

  const stored = await pom.listProductPackagingPrices({
    product_packaging_id: ladder.map((rung) => rung.id),
    ...(body.segment_ref ? { segment_ref: body.segment_ref } : {}),
  })
  const rungById = new Map(ladder.map((rung) => [rung.id, rung]))

  const prices: TierPrice[] = stored.flatMap((price) => {
    const rung = rungById.get(price.product_packaging_id as string)
    if (!rung) {
      return []
    }
    return [
      {
        packaging_unit_id: rung.packaging_unit_id,
        rate: String(price.rate),
        basis: price.basis as TierPrice["basis"],
        margin_pct: price.margin_pct == null ? undefined : String(price.margin_pct),
        discount_pct:
          price.discount_pct == null ? undefined : String(price.discount_pct),
      },
    ]
  })

  const hasFloor =
    body.cost_per_base_unit !== undefined && body.mrp_per_base_unit !== undefined

  const advice = advisePackaging({
    rungs,
    prices,
    base_quantity: requested.conversion_factor * body.quantity,
    cost_per_base_unit: body.cost_per_base_unit ?? "0",
    // A ceiling above every conceivable rate, used only when no real MRP was
    // supplied. The clamp then never fires, and the fields it would have
    // affected are stripped below rather than returned as though meaningful.
    mrp_per_base_unit: body.mrp_per_base_unit ?? "999999999",
  })

  if (!advice) {
    return res.status(422).json({ lines: null, failure: "no_base_price" })
  }

  res.json({
    ...advice,
    // Said explicitly so a client cannot mistake a missing floor for a met one.
    has_floor: hasFloor,
    requested_unit: {
      packaging_unit_id: requested.packaging_unit_id,
      unit_code: requested.unit_code,
      conversion_factor: requested.conversion_factor,
    },
  })
}
