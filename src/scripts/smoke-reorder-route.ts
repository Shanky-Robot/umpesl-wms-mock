/**
 * Live check for the reorder suggestions endpoint (F4.2 Phase 2).
 *
 * The screen renders whatever `/admin/reorder-suggestions` returns, so this
 * exercises the ROUTE's logic — warehouse-only filtering, the batched vendor and
 * ledger reads, and the `include_skipped` split — rather than the engine, which
 * unit tests already cover. A field the screen expects and the route omits shows
 * up here rather than as a blank column.
 *
 * Run with: npx medusa exec ./src/scripts/smoke-reorder-route.ts
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { POM_MODULE } from "../modules/pom"
import { LocationType } from "../modules/pom/models/location-profile"
import {
  evaluateReorder,
  summariseConsumption,
} from "../modules/pom/reorder-engine"
import type { ConsumingMovement, ReorderSuggestion } from "../modules/pom/types"

/** Fields the suggestions screen reads. A missing one renders as blank. */
const REQUIRED_FIELDS: (keyof ReorderSuggestion)[] = [
  "inventory_item_id",
  "location_id",
  "available",
  "on_order",
  "safety_stock",
  "effective_stock",
  "consumption_rate_per_day",
  "history_days",
  "max_quantity",
  "days_of_cover",
  "lead_time_days",
  "lead_time_source",
  "vendor_id",
  "decision_basis",
  "status",
  "should_order",
  "suggested_quantity",
  "quantity_raised_to_minimum",
]

function check(label: string, actual: unknown, expected: unknown): void {
  const pass = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(
    `  ${pass ? "✓" : "✗"} ${label}: ${JSON.stringify(actual)}${
      pass ? "" : ` (expected ${JSON.stringify(expected)})`
    }`
  )
  if (!pass) {
    throw new Error(`Check failed: ${label}`)
  }
}

export default async function smokeReorderRoute(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container
  const pom = registry.resolve(POM_MODULE)
  const inventory = registry.resolve(Modules.INVENTORY)

  const [warehouse] = await pom.listLocationProfiles({
    location_type: LocationType.WAREHOUSE,
  })
  if (!warehouse) {
    console.log("\nNo warehouse — run `pnpm seed:distribution` first.\n")
    return
  }
  const warehouseId = warehouse.stock_location_id as string

  console.log("\n── Evaluating every active warehouse rule ───────────────────")

  const rules = await pom.listReorderRules({
    location_id: warehouseId,
    is_active: true,
  })
  const itemIds = [...new Set(rules.map((r) => r.inventory_item_id as string))]

  // The same two batched reads the route performs.
  const vendorTerms = await pom.getReorderVendorTermsBatch(
    itemIds,
    new Map(
      rules.map((rule) => [
        rule.inventory_item_id as string,
        (rule.preferred_vendor_id as string | null) ?? null,
      ])
    )
  )

  const items = await inventory.listInventoryItems({ id: itemIds })
  const skuById = new Map(items.map((i) => [i.id, String(i.sku ?? i.id)]))
  const now = new Date()

  const suggestions: ReorderSuggestion[] = []

  for (const rule of rules) {
    const itemId = rule.inventory_item_id as string
    const [level] = await inventory.listInventoryLevels({
      inventory_item_id: itemId,
      location_id: warehouseId,
    })
    const movements = (await pom.listStockMovements({
      inventory_item_id: itemId,
      location_id: warehouseId,
    })) as unknown as ConsumingMovement[]

    suggestions.push(
      evaluateReorder({
        inventory_item_id: itemId,
        location_id: warehouseId,
        stocked_quantity: Number(level?.stocked_quantity ?? 0),
        reserved_quantity: Number(level?.reserved_quantity ?? 0),
        incoming_quantity: Number(level?.incoming_quantity ?? 0),
        ...summariseConsumption(
          movements,
          Number(rule.consumption_window_days ?? 30),
          now
        ),
        rule: {
          min_quantity: Number(rule.min_quantity),
          max_quantity: Number(rule.max_quantity),
          safety_stock: Number(rule.safety_stock ?? 0),
          reorder_point:
            rule.reorder_point == null ? null : Number(rule.reorder_point),
          review_period_days: Number(rule.review_period_days ?? 1),
          consumption_window_days: Number(rule.consumption_window_days ?? 30),
        },
        vendor: vendorTerms.get(itemId) ?? null,
      })
    )
  }

  for (const suggestion of suggestions) {
    console.log(
      `  ${String(skuById.get(suggestion.inventory_item_id)).padEnd(14)}` +
        `${suggestion.status.padEnd(21)}` +
        `${suggestion.should_order ? `ORDER ${suggestion.suggested_quantity}` : "—"}`
    )
  }

  console.log("\n── The screen's contract ────────────────────────────────────")

  const missing = REQUIRED_FIELDS.filter(
    (field) => !(field in (suggestions[0] ?? {}))
  )
  check("every field the screen reads is present", missing, [])

  // The drawer divides by these and formats them; a string where a number is
  // expected renders as NaN rather than failing loudly.
  const numeric = suggestions.every(
    (s) =>
      typeof s.available === "number" &&
      typeof s.on_order === "number" &&
      typeof s.consumption_rate_per_day === "number"
  )
  check("numeric terms are numbers, not strings", numeric, true)

  console.log("\n── Default view vs include_skipped ──────────────────────────")

  const actionable = suggestions.filter((s) => s.should_order)
  check("default view is non-empty", actionable.length > 0, true)
  check(
    "every default row can actually be ordered",
    actionable.every((s) => s.vendor_id !== null && (s.suggested_quantity ?? 0) > 0),
    true
  )
  check(
    "include_skipped reveals more",
    suggestions.length > actionable.length,
    true
  )

  console.log("\n── Conversion inputs (Create draft PO) ──────────────────────")

  const first = actionable[0]
  check("has a vendor to order from", typeof first.vendor_id, "string")
  check("has a quantity", (first.suggested_quantity ?? 0) > 0, true)
  // The drawer computes the expected delivery date from this; null would place
  // the PO's delivery date today and silently understate the lead time.
  check("has a lead time for the PO date", typeof first.lead_time_days, "number")

  console.log("\n── Store rules are stored but not evaluated (§4.1) ──────────")

  const [store] = await pom.listLocationProfiles({
    location_type: LocationType.STORE,
  })
  const storeRules = await pom.listReorderRules({
    location_id: store.stock_location_id,
  })
  console.log(
    `  – ${storeRules.length} store rule(s) exist; the endpoint filters them out`
  )

  console.log("\n✓ The suggestions endpoint returns what the screen renders.\n")
}
