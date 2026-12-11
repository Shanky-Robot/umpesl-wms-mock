/**
 * Pre-flight check: is the database in the state the demo script describes?
 *
 * **Why this exists.** The seeded history is generated relative to the day it is
 * written and ages from there. Re-running the seed without purging first does
 * nothing at all, so a database left over from last week still *looks* seeded
 * while quietly producing different answers — items that should read ORDER
 * start reading `insufficient_history`, and "Generate from Demand" produces one
 * purchase order instead of three.
 *
 * That failure is invisible until you are in front of the client. This makes it
 * visible in five seconds beforehand.
 *
 * Run with:  pnpm exec medusa exec ./src/scripts/check-demo-ready.ts
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { POM_MODULE } from "../modules/pom"

/** What the script promises will be on screen. */
const EXPECTED = {
  orderableItems: 4,
  vendorsWithOrders: 3,
  packagingUnits: 10,
  ladderedItems: 8,
  purchaseOrders: 11,
  personas: 4,
}

export default async function checkDemoReady(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  const pom = registry.resolve(POM_MODULE)
  const users = registry.resolve(Modules.USER)

  const failures: string[] = []
  const report = (
    label: string,
    actual: number,
    expected: number,
    hint: string
  ) => {
    const ok = actual === expected
    console.log(
      `  ${ok ? "✓" : "✗"} ${label.padEnd(34)} ${String(actual).padStart(3)} / ${expected}`
    )
    if (!ok) {
      failures.push(`${label}: found ${actual}, expected ${expected} — ${hint}`)
    }
  }

  console.log("\n── Demo readiness ───────────────────────────────────────────")

  // ── Freshness: the check that actually catches the stale-data trap ────────
  const movements = await pom.listStockMovements(
    {},
    { order: { occurred_at: "DESC" }, take: 1 }
  )
  const latest = movements[0]?.occurred_at
    ? new Date(movements[0].occurred_at as unknown as string)
    : null
  // Clamped at zero: the seed writes movements through the end of today, so a
  // freshly seeded database reads as −1 without it.
  const staleDays = latest
    ? Math.max(0, Math.floor((Date.now() - latest.getTime()) / 86_400_000))
    : null

  if (staleDays === null) {
    failures.push("No movement history at all — run the distribution seed")
    console.log("  ✗ movement history                    none")
  } else {
    console.log(
      `  ${staleDays <= 1 ? "✓" : "✗"} history ends                       ` +
        `${staleDays} day(s) ago`
    )
    if (staleDays > 1) {
      failures.push(
        `History is ${staleDays} days old — purge and reseed, or rates and ` +
          `statuses will not match the script`
      )
    }
  }

  // ── The numbers the script quotes ─────────────────────────────────────────
  const units = await pom.listPackagingUnits({})
  report(
    "packaging units",
    units.length,
    EXPECTED.packagingUnits,
    "reseed the distribution demo"
  )

  const rungs = await pom.listProductPackagings({})
  const ladderedItems = new Set(
    rungs.map((rung) => rung.inventory_item_id as string)
  )
  report(
    "items with a packaging ladder",
    ladderedItems.size,
    EXPECTED.ladderedItems,
    "reseed the distribution demo"
  )

  const orders = await pom.listPurchaseOrders({})
  report(
    "purchase orders",
    orders.length,
    EXPECTED.purchaseOrders,
    "reseed, or purge legacy procurement data"
  )

  // Legacy data is a separate failure from a missing seed, so it is named
  // separately — the fix is a different script.
  const vendors = await pom.listVendors({})
  const legacy = vendors.filter(
    (vendor) => !String(vendor.vendor_code ?? "").startsWith("SEED-")
  )
  console.log(
    `  ${legacy.length === 0 ? "✓" : "✗"} non-demo vendors                   ` +
      `${legacy.length} / 0`
  )
  if (legacy.length > 0) {
    failures.push(
      `${legacy.length} non-demo vendor(s) present — run purge-legacy-procurement.ts`
    )
  }

  const personaUsers = await users.listUsers({})
  const demoUsers = personaUsers.filter((user) =>
    String(user.email ?? "").endsWith("@hitomile.demo")
  )
  report(
    "demo personas",
    demoUsers.length,
    EXPECTED.personas,
    "run seed-demo-personas.ts"
  )

  console.log("")

  if (failures.length === 0) {
    console.log("✓ Ready. The numbers in the script will match the screen.\n")
    return
  }

  console.log("✗ NOT READY:\n")
  for (const failure of failures) {
    console.log(`  · ${failure}`)
  }
  console.log(
    "\n  Full rebuild:\n" +
      "    pnpm exec medusa exec ./src/scripts/purge-distribution-demo.ts\n" +
      "    pnpm exec medusa exec ./src/scripts/seed-distribution-demo.ts\n" +
      "    pnpm exec medusa exec ./src/scripts/seed-demo-personas.ts\n"
  )
}
