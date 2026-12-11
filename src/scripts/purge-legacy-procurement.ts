/**
 * Remove procurement data left over from the naval/defence build.
 *
 * Cortex was first built against a defence procurement scenario, and the
 * database still carries its vendors, purchase orders and test products. On an
 * FMCG demo those are the first thing on screen and they are badly off-message
 * — "Cochin Shipyard Ltd" in a list of snack suppliers.
 *
 * **This is destructive and irreversible.** It deletes rows nothing else in the
 * codebase created, so it is a script rather than a migration: migrations run
 * everywhere, and this should only ever run where somebody has decided it
 * should.
 *
 * **Scoped by exclusion, deliberately.** Everything the distribution seed writes
 * is prefixed `SEED-`, so this removes what is NOT prefixed rather than trying
 * to enumerate what is legacy. A list of naval vendor codes would go stale the
 * first time somebody added one.
 *
 * Run with:  pnpm exec medusa exec ./src/scripts/purge-legacy-procurement.ts
 * Dry run:   PURGE_DRY_RUN=1 pnpm exec medusa exec ./src/scripts/purge-legacy-procurement.ts
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { POM_MODULE } from "../modules/pom"

/** Everything the distribution seed writes carries this prefix. */
const SEED_PREFIX = "SEED-"

/**
 * Products created by hand while testing, which are not inventory items and so
 * are invisible to the distribution seed's own cleanup.
 */
const TEST_PRODUCT_TITLES = [
  "Test Beverage",
  "Strawberry Jam",
  "Coke 750ml",
  "Lays",
]

export default async function purgeLegacyProcurement(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  const pom = registry.resolve(POM_MODULE)
  const product = registry.resolve(Modules.PRODUCT)

  const dryRun = process.env.PURGE_DRY_RUN === "1"
  const plan: string[] = []
  const act = async (label: string, run: () => Promise<unknown>) => {
    plan.push(label)
    if (!dryRun) {
      await run()
    }
  }

  console.log(
    dryRun
      ? "\n── DRY RUN — nothing will be deleted ─────────────────────────"
      : "\n── Purging legacy procurement data ───────────────────────────"
  )

  // ── Vendors not written by the seed, and everything hanging off them ───────
  const vendors = (await pom.listVendors({})).filter(
    (vendor) => !String(vendor.vendor_code ?? "").startsWith(SEED_PREFIX)
  )
  const vendorIds = vendors.map((vendor) => vendor.id as string)

  if (vendorIds.length > 0) {
    // Purchase orders first: their lines, approvals and deliveries reference
    // them, and deleting the parent first would strand all three.
    const orders = await pom.listPurchaseOrders({ vendor_id: vendorIds })
    const orderIds = orders.map((order) => order.id as string)

    if (orderIds.length > 0) {
      const lines = await pom.listPurchaseOrderLineItems({
        purchase_order_id: orderIds,
      })
      if (lines.length > 0) {
        await act(`${lines.length} purchase-order line items`, () =>
          pom.deletePurchaseOrderLineItems(lines.map((l) => l.id as string))
        )
      }

      const approvals = await pom.listPurchaseOrderApprovals({
        purchase_order_id: orderIds,
      })
      if (approvals.length > 0) {
        await act(`${approvals.length} approvals`, () =>
          pom.deletePurchaseOrderApprovals(approvals.map((a) => a.id as string))
        )
      }

      const deliveries = await pom.listPurchaseOrderDeliveries({
        purchase_order_id: orderIds,
      })
      if (deliveries.length > 0) {
        await act(`${deliveries.length} deliveries`, () =>
          pom.deletePurchaseOrderDeliveries(deliveries.map((d) => d.id as string))
        )
      }

      await act(`${orderIds.length} purchase orders`, () =>
        pom.deletePurchaseOrders(orderIds)
      )
    }

    const contracts = await pom.listContracts({ vendor_id: vendorIds })
    if (contracts.length > 0) {
      await act(`${contracts.length} contracts`, () =>
        pom.deleteContracts(contracts.map((c) => c.id as string))
      )
    }

    const mappings = await pom.listVendorItems({ vendor_id: vendorIds })
    if (mappings.length > 0) {
      await act(`${mappings.length} vendor-item mappings`, () =>
        pom.deleteVendorItems(mappings.map((m) => m.id as string))
      )
    }

    await act(
      `${vendorIds.length} vendors (${vendors
        .map((v) => v.vendor_code)
        .join(", ")})`,
      () => pom.deleteVendors(vendorIds)
    )
  }

  // ── Orphans: documents pointing at a vendor that no longer exists ─────────
  //
  // Deleting a vendor does not cascade to its purchase orders, so earlier
  // clean-ups left five behind — including one whose `vendor_id` is the literal
  // string "ABC123". They render as a row with a blank supplier, which is worse
  // than either keeping or removing them cleanly.
  const liveVendorIds = new Set(
    (await pom.listVendors({})).map((vendor) => vendor.id as string)
  )
  const orphanOrders = (await pom.listPurchaseOrders({})).filter(
    (order) => !liveVendorIds.has(order.vendor_id as string)
  )
  if (orphanOrders.length > 0) {
    const orphanIds = orphanOrders.map((order) => order.id as string)
    const orphanLines = await pom.listPurchaseOrderLineItems({
      purchase_order_id: orphanIds,
    })
    if (orphanLines.length > 0) {
      await act(`${orphanLines.length} orphaned line items`, () =>
        pom.deletePurchaseOrderLineItems(
          orphanLines.map((line) => line.id as string)
        )
      )
    }
    await act(
      `${orphanIds.length} orphaned purchase orders (no vendor row)`,
      () => pom.deletePurchaseOrders(orphanIds)
    )
  }

  const orphanContracts = (await pom.listContracts({})).filter(
    (contract) => !liveVendorIds.has(contract.vendor_id as string)
  )
  if (orphanContracts.length > 0) {
    await act(`${orphanContracts.length} orphaned contracts`, () =>
      pom.deleteContracts(orphanContracts.map((c) => c.id as string))
    )
  }

  // ── Hand-made test products ───────────────────────────────────────────────
  const products = await product.listProducts({ title: TEST_PRODUCT_TITLES })
  if (products.length > 0) {
    await act(
      `${products.length} test products (${products
        .map((p: { title: string }) => p.title)
        .join(", ")})`,
      () => product.deleteProducts(products.map((p: { id: string }) => p.id))
    )
  }

  if (plan.length === 0) {
    console.log("\n  Nothing to purge — the database is already clean.\n")
    return
  }

  console.log("")
  for (const line of plan) {
    console.log(`  ${dryRun ? "would delete" : "deleted"} ${line}`)
  }
  console.log(
    dryRun
      ? "\nDry run complete. Re-run without PURGE_DRY_RUN to apply.\n"
      : "\n✓ Legacy procurement data removed. Seeded data is untouched.\n"
  )
}
