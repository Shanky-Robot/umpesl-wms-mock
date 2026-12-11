import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import { PriceBasis } from "../../../modules/pom/models/product-packaging-price"
import {
  resolvePrice,
  type TierPrice,
} from "../../../modules/pom/packaging-pricing"
import type { PackagingRung } from "../../../modules/pom/packaging"

/**
 * Tier rates for a product's ladder (F6.1).
 *
 * **The GET returns a rate for every rung, priced or not.** A tier with no
 * stored row is priced at `tier 1 rate x conversion_factor` and flagged
 * `is_derived`. That is the derive-by-default rule, and returning derived rows
 * here rather than computing them in the client is what stops the stepper and
 * order entry disagreeing about what an unpriced tier costs.
 *
 * A tier that has never been priced therefore looks like a normal priced tier
 * with `is_derived: true` — not like an empty field. It is not an empty state.
 */

const PriceSchema = z.object({
  product_packaging_id: z.string().min(1, "Packaging rung is required"),
  /** Decimal string — never a float. See `money.ts`. */
  rate: z.union([z.string(), z.number()]).transform((v) => String(v)),
  currency: z.string().length(3).optional(),
  basis: z
    .enum([
      PriceBasis.COST_PLUS_MARGIN,
      PriceBasis.MRP_LESS_DISCOUNT,
      PriceBasis.ABSOLUTE,
    ])
    .optional()
    .default(PriceBasis.ABSOLUTE),
  margin_pct: z.union([z.string(), z.number()]).nullable().optional(),
  discount_pct: z.union([z.string(), z.number()]).nullable().optional(),
  segment_ref: z.string().nullable().optional(),
  valid_from: z.coerce.date().nullable().optional(),
  valid_to: z.coerce.date().nullable().optional(),
  metadata: z.record(z.unknown()).optional(),
})

const ListQuerySchema = z.object({
  inventory_item_id: z.string().min(1, "inventory_item_id is required"),
  segment_ref: z.string().optional(),
})

/**
 * @route GET /admin/packaging-prices?inventory_item_id=...
 * @description Every rung with its rate, derived where none is stored.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { inventory_item_id, segment_ref } = parsed.data

  const pom = req.scope.resolve(POM_MODULE)
  const rungs = await pom.getPackagingLadder(inventory_item_id)

  const stored = await pom.listProductPackagingPrices({
    product_packaging_id: rungs.map((rung) => rung.id),
    ...(segment_ref ? { segment_ref } : {}),
  })
  const byRung = new Map(
    stored.map((price) => [price.product_packaging_id as string, price])
  )

  const base = rungs.find((rung) => rung.tier === 1)
  const basePrice = base ? byRung.get(base.id) : undefined

  res.json({
    packaging_prices: rungs.map((rung) => {
      const own = byRung.get(rung.id)
      if (own) {
        return { ...own, product_packaging_id: rung.id, is_derived: false }
      }
      // Derived: the rate tier 1 implies for this pack size. Not persisted —
      // storing it would make a later change to tier 1 stop propagating.
      return {
        id: null,
        product_packaging_id: rung.id,
        rate: basePrice
          ? String(Number(basePrice.rate) * rung.conversion_factor)
          : null,
        currency: basePrice?.currency ?? "INR",
        basis: basePrice?.basis ?? PriceBasis.ABSOLUTE,
        margin_pct: basePrice?.margin_pct ?? null,
        discount_pct: basePrice?.discount_pct ?? null,
        is_derived: true,
        segment_ref: segment_ref ?? null,
      }
    }),
    count: rungs.length,
  })
}

/**
 * @route POST /admin/packaging-prices
 * @description Set a tier's rate explicitly. Upserts on rung + segment.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = PriceSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const [existing] = await pom.listProductPackagingPrices({
    product_packaging_id: body.product_packaging_id,
    segment_ref: body.segment_ref ?? null,
  })

  // The service owns the write: it keeps the exact decimal strings intact and
  // records that a typed rate is an override, not a derived one.
  const saved = await pom.upsertPackagingPrice(body)

  res.status(existing ? 200 : 201).json({
    packaging_price: Array.isArray(saved) ? saved[0] : saved,
  })
}

/** Preview input — mirrors `resolvePrice`, plus the ids it needs to look up. */
const ResolveSchema = z.object({
  inventory_item_id: z.string().min(1),
  packaging_unit_id: z.string().min(1),
  quantity: z.number().int().positive(),
  cost_per_base_unit: z.union([z.string(), z.number()]).transform(String),
  mrp_per_base_unit: z.union([z.string(), z.number()]).transform(String),
  entered_rate: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v === undefined ? undefined : String(v))),
  segment_ref: z.string().optional(),
})

/**
 * @route PUT /admin/packaging-prices
 * @description Price a hypothetical line without persisting anything.
 *
 * A PUT on the collection rather than a nested `/resolve` path, so the whole
 * surface stays under one middleware matcher and one field-filter — a separate
 * path is a separate thing to remember to gate, and forgetting turns this into a
 * side channel around the field permissions on `rate` and `margin_pct`.
 *
 * The stepper and order entry both call this so neither reimplements the
 * pipeline; two implementations would eventually disagree.
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ResolveSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  const pom = req.scope.resolve(POM_MODULE)
  const ladder = await pom.getPackagingLadder(body.inventory_item_id)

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

  const stored = await pom.listProductPackagingPrices({
    product_packaging_id: ladder.map((rung) => rung.id),
    ...(body.segment_ref ? { segment_ref: body.segment_ref } : {}),
  })
  const rungById = new Map(ladder.map((rung) => [rung.id, rung]))

  // flatMap rather than map+filter: a type predicate over a union whose members
  // are structurally narrower than TierPrice does not narrow cleanly, and the
  // empty-array form says the same thing without one.
  const prices: TierPrice[] = stored.flatMap((price) => {
    const rung = rungById.get(price.product_packaging_id as string)
    if (!rung) {
      return []
    }
    return [
      {
        packaging_unit_id: rung.packaging_unit_id,
        // Stringified deliberately — these are exact decimals, and the engine
        // parses them rather than doing float arithmetic.
        rate: String(price.rate),
        basis: price.basis as TierPrice["basis"],
        margin_pct: price.margin_pct == null ? undefined : String(price.margin_pct),
        discount_pct:
          price.discount_pct == null ? undefined : String(price.discount_pct),
      },
    ]
  })

  const result = resolvePrice({
    rungs,
    prices,
    packaging_unit_id: body.packaging_unit_id,
    quantity: body.quantity,
    cost_per_base_unit: body.cost_per_base_unit,
    mrp_per_base_unit: body.mrp_per_base_unit,
    entered_rate: body.entered_rate,
  })

  if (!result.ok) {
    // A failure is an ordinary outcome the UI renders, not an exception — but
    // it must never fall back to a guessed price. 422 with the reason.
    return res.status(422).json({ resolved: null, failure: result.failure })
  }

  res.json({ resolved: result.line })
}
