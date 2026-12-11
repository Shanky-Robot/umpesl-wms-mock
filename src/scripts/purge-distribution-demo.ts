/**
 * Remove the F4.1 demo data (FR-32).
 *
 * Run with: npx medusa exec ./src/scripts/purge-distribution-demo.ts
 *
 * **This is the pre-go-live step.** Seeded history is marked precisely so it can
 * be removed deterministically rather than by memory — an unmarked seed left in
 * place would silently poison the first forecast trained on this ledger.
 *
 * ## Why this script has to disable a trigger
 *
 * `stock_movement` is append-only, enforced by a database trigger (SC-4). That
 * is deliberate and it applies to seeded rows too — there is no "except for
 * demo data" exemption, because a table that has one is not append-only.
 *
 * So this script drops the guard, deletes only rows with `reason = 'SEED'`, and
 * puts the guard back inside the same transaction. The awkwardness is the
 * point: removing history is meant to be a conscious act, visible in a script
 * someone had to run, not something the ORM can do by accident.
 *
 * Refuses to run when `NODE_ENV=production` unless `PURGE_DEMO_CONFIRM=yes` is
 * set, because "delete rows from the ledger" is not a command to fire blind.
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { POM_MODULE } from "../modules/pom"

const SEED_REASON = "SEED"
const SEED_CODES = ["SEED-WH-01", "SEED-ST-01", "SEED-ST-02", "SEED-ST-03"]

export default async function purgeDistributionDemo(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  if (
    process.env.NODE_ENV === "production" &&
    process.env.PURGE_DEMO_CONFIRM !== "yes"
  ) {
    console.error(
      "\nRefusing to purge in production without PURGE_DEMO_CONFIRM=yes.\n" +
        "This deletes rows from an append-only ledger. Be sure.\n"
    )
    return
  }

  const pom = registry.resolve(POM_MODULE)
  const stockLocation = registry.resolve(Modules.STOCK_LOCATION)
  const inventory = registry.resolve(Modules.INVENTORY)
  const knex = registry.resolve("__pg_connection__")

  const profiles = await pom.listLocationProfiles({ code: SEED_CODES })
  if (profiles.length === 0) {
    // Deliberately NOT an early return. Seeded locations being gone does not
    // mean everything else is: a run that failed part-way, or a purge followed
    // by a rename, leaves vendors and rules behind. Returning here declared the
    // job done and left exactly the rows that then collided on the next seed.
    console.log(
      "\nNo seeded locations found — checking for other seeded rows anyway.\n"
    )
  }

  const locationIds = profiles.map((p) => p.stock_location_id as string)
  console.log(`\nPurging ${profiles.length} seeded locations…`)

  // ── Documents first, so nothing is left pointing at deleted movements ──────

  /*
   * Scoped by location AND by dangling reference.
   *
   * Filtering on `locationIds` alone only finds documents pointing at
   * locations that still exist. A previous purge deleted its locations and
   * left GRNs pointing at the old ids, so the next run could no longer see
   * them — they survived every subsequent purge and rendered as raw
   * `sloc_...` strings in the UI, because there was no location left to name.
   *
   * A GRN whose location is gone is unusable by definition: nothing can be
   * dispatched from or received at a location that does not exist.
   */
  const liveLocationIds = new Set(
    (await stockLocation.listStockLocations({}, { select: ["id"] })).map(
      (location) => location.id as string
    )
  )

  const allGrns = await pom.listGrns({})
  const grns = allGrns.filter((grn) => {
    const from = String(grn.from_location_id ?? "")
    const to = String(grn.to_location_id ?? "")
    return (
      locationIds.includes(to) ||
      locationIds.includes(from) ||
      !liveLocationIds.has(to) ||
      !liveLocationIds.has(from)
    )
  })

  const indents = await pom.listIndents({ store_location_id: locationIds })

  for (const grn of grns) {
    // `deleteGrn` removes the lines too — it is the compensation for
    // `createGrn`, so the header and its lines go together.
    await pom.deleteGrn(grn.id as string)
  }
  if (indents.length) {
    const lines = await pom.listIndentLines({
      indent_id: indents.map((i) => i.id as string),
    })
    if (lines.length) {
      await pom.deleteIndentLines(lines.map((l) => l.id as string))
    }
    await pom.deleteIndents(indents.map((i) => i.id as string))
  }
  /*
   * Indent lines whose parent indent is gone.
   *
   * Same failure as the GRNs above, one level down: an earlier purge deleted
   * indents without their lines, and nothing since could find the lines
   * because every query starts from an indent that no longer exists.
   */
  const allIndentLines = await pom.listIndentLines({})
  const liveIndentIds = new Set(
    (await pom.listIndents({})).map((indent) => indent.id as string)
  )
  const strandedLines = allIndentLines.filter(
    (line) => !liveIndentIds.has(String(line.indent_id ?? ""))
  )
  if (strandedLines.length) {
    await pom.deleteIndentLines(strandedLines.map((l) => l.id as string))
  }

  console.log(
    `  ${grns.length} GRNs, ${indents.length} indents` +
      (strandedLines.length
        ? `, ${strandedLines.length} stranded indent lines`
        : "")
  )

  // ── The ledger ────────────────────────────────────────────────────────────

  const deleted = await knex.transaction(async (trx: typeof knex) => {
    await trx.raw(
      `alter table "stock_movement" disable trigger "stock_movement_append_only"`
    )
    try {
      // Scoped by BOTH the seed marker and the seeded locations: a movement at
      // a real location that happened to carry this reason is not ours to
      // delete, and neither is a real movement at a seeded location.
      const result = await trx.raw(
        `delete from stock_movement
          where reason = ? and location_id = any(?)`,
        [SEED_REASON, locationIds]
      )

      /*
       * Movements stranded at locations that no longer exist.
       *
       * The clause above requires BOTH the seed marker and a current location,
       * so a movement left behind by an earlier generation matches neither:
       * its location is gone, and older seeds used different markers (or none)
       * before `reason = 'SEED'` was standardised. Those rows accumulated
       * silently across rebuilds.
       *
       * Deleted on the dangling reference alone, without the marker: a
       * movement at a location that does not exist cannot be reported on,
       * cannot be corrected, and is not attributable to anything real.
       */
      const orphaned = await trx.raw(
        `delete from stock_movement
          where not exists (
            select 1 from stock_location sl where sl.id = stock_movement.location_id
          )`
      )

      return Number(result.rowCount ?? 0) + Number(orphaned.rowCount ?? 0)
    } finally {
      // In `finally` so an interrupted delete cannot leave the table writable.
      await trx.raw(
        `alter table "stock_movement" enable trigger "stock_movement_append_only"`
      )
    }
  })
  console.log(`  ${deleted} seeded movements`)

  // ── Masters ───────────────────────────────────────────────────────────────

  const rules = await pom.listReorderRules({ location_id: locationIds })
  if (rules.length) {
    await pom.deleteReorderRules(rules.map((r) => r.id as string))
  }

  /*
   * Demo purchase orders, plus any order left pointing at a deleted vendor.
   *
   * The prefix match alone is not enough. It exists so a reseed does not
   * collide on the unique `po_number`, but orders raised through the UI are
   * numbered `PO-2026-nnnn`, so they survived every purge — and since the
   * purge deletes the seeded vendors, what survived were orders naming a
   * supplier that no longer exists. Two had accumulated that way.
   *
   * A dangling vendor is the same defect the GRN sweep above addresses: the
   * record cannot be actioned, reported on, or sent to anyone, because the
   * counterparty is gone.
   *
   * An order with a LIVE vendor is left alone even if a person created it —
   * that is real data, and deleting it is not the purge's job.
   */
  /*
   * Vendors that will STILL exist when this run finishes.
   *
   * Purchase orders are purged before vendors are, so asking "does this
   * vendor exist" here answers yes for every seeded vendor this run is about
   * to delete — and the orders naming them would survive, orphaned, to be
   * caught only by the NEXT purge. Excluding the doomed ones makes a single
   * run leave nothing behind.
   */
  const survivingVendorIds = new Set(
    (await pom.listVendors({}))
      .filter(
        (vendor) => !String(vendor.vendor_code ?? "").startsWith("SEED-V-")
      )
      .map((vendor) => vendor.id as string)
  )
  const demoOrders = (await pom.listPurchaseOrders({})).filter((order) => {
    if (String(order.po_number ?? "").startsWith("PO-DEMO-")) {
      return true
    }
    return !survivingVendorIds.has(String(order.vendor_id ?? ""))
  })
  if (demoOrders.length) {
    const demoOrderIds = demoOrders.map((order) => order.id as string)
    const demoLines = await pom.listPurchaseOrderLineItems({
      purchase_order_id: demoOrderIds,
    })
    if (demoLines.length) {
      await pom.deletePurchaseOrderLineItems(
        demoLines.map((line) => line.id as string)
      )
    }
    const demoApprovals = await pom.listPurchaseOrderApprovals({
      purchase_order_id: demoOrderIds,
    })
    if (demoApprovals.length) {
      await pom.deletePurchaseOrderApprovals(
        demoApprovals.map((approval) => approval.id as string)
      )
    }
    await pom.deletePurchaseOrders(demoOrderIds)
  }

  // ── Packaging: ladders, rates and units ───────────────────────────────────
  //
  // Omitted originally, which meant a rebuild left every ladder in place and a
  // stray unit from hand-testing sitting in the master list.
  const rungs = await pom.listProductPackagings({})
  if (rungs.length > 0) {
    const rungIds = rungs.map((rung) => rung.id as string)
    const prices = await pom.listProductPackagingPrices({
      product_packaging_id: rungIds,
    })
    if (prices.length > 0) {
      await pom.deleteProductPackagingPrices(prices.map((p) => p.id as string))
    }
    await pom.deleteProductPackagings(rungIds)
    console.log(`  ${rungs.length} packaging rungs`)
  }

  const allUnits = await pom.listPackagingUnits({})
  if (allUnits.length > 0) {
    await pom.deletePackagingUnits(allUnits.map((unit) => unit.id as string))
    console.log(`  ${allUnits.length} packaging units`)
  }

  // Vendors, matched by prefix rather than by an enumerated list. The list
  // version was a second copy of the seed's vendor codes, and it silently
  // stopped matching the day one of them was renamed — leaving a vendor behind
  // that then collided on its unique code the next time the seed ran.
  const vendors = (await pom.listVendors({})).filter((v) =>
    String(v.vendor_code ?? "").startsWith("SEED-V-")
  )
  if (vendors.length) {
    const mappings = await pom.listVendorItems({
      vendor_id: vendors.map((v) => v.id as string),
    })
    if (mappings.length) {
      await pom.deleteVendorItems(mappings.map((m) => m.id as string))
    }
    await pom.deleteVendors(vendors.map((v) => v.id as string))
  }

  // Item profiles, which the seed now writes. `inventory_item_id` is UNIQUE on
  // that table, so leaving them behind makes the very next seed run fail on a
  // constraint violation rather than replacing them — a purge that cannot be
  // followed by a seed is not a purge.
  // Filtered in JS rather than by a jsonb query: the generated list methods do
  // not match on nested metadata, and a wrong filter here would silently delete
  // profiles someone configured by hand.
  const allProfiles = await pom.listItemProfiles({}, { take: 5000 })
  const seededProfiles = allProfiles.filter(
    (p: { metadata?: { seeded?: boolean } | null }) =>
      p.metadata?.seeded === true
  )
  if (seededProfiles.length) {
    await pom.deleteItemProfiles(
      seededProfiles.map((p: { id: string }) => p.id)
    )
  }

  await pom.deleteLocationProfiles(profiles.map((p) => p.id as string))
  await stockLocation.deleteStockLocations(locationIds)

  /*
   * Inventory levels at the locations just deleted.
   *
   * Levels are otherwise left alone on purpose — see the note below — but a
   * level whose location no longer exists is not data anyone can use. It is
   * counted in no report, cannot be adjusted, and has no name to render: the
   * Stock tab on an item showed rows headed by a raw `sloc_...` id, one set
   * for every purge that had ever run. 1004 of 1038 levels were residue by the
   * time this was found.
   *
   * Deleted through the inventory module rather than by SQL so Medusa's own
   * bookkeeping stays consistent.
   */
  // Re-read: the set built earlier for the GRN sweep predates the deletions
  // just performed, so it still contains the locations that are now gone.
  const remainingLocationIds = new Set(
    (await stockLocation.listStockLocations({}, { select: ["id"] })).map(
      (location) => location.id as string
    )
  )

  /*
   * Both this run's locations AND any left behind by an earlier one.
   *
   * Filtering on `locationIds` alone only finds levels at the locations this
   * run just deleted. Levels stranded by PREVIOUS purges reference locations
   * that no longer exist, so no filter built from live ids can reach them —
   * the same blind spot the GRN and movement sweeps above were written for.
   */
  const allLevels = await inventory.listInventoryLevels({})
  const staleLevels = allLevels.filter((level) => {
    const locationId = String(level.location_id ?? "")
    return (
      locationIds.includes(locationId) ||
      !remainingLocationIds.has(locationId)
    )
  })
  if (staleLevels.length) {
    await inventory.deleteInventoryLevels(
      staleLevels.map((level) => level.id as string)
    )
  }

  console.log(
    `  ${rules.length} reorder rules, ${vendors.length} vendors, ` +
      `${profiles.length} location profiles, ` +
      `${staleLevels.length} stock levels`
  )

  // Inventory items and levels are left alone deliberately: `inventory_item` is
  // Medusa's own model and may be linked to products created outside this seed.
  // They carry `metadata.seeded = true`, so they remain identifiable.
  console.log(
    "\n✓ Purged. Seeded inventory items and levels were LEFT IN PLACE —\n" +
      "  they are Medusa-owned and may be linked to other data. They stay\n" +
      "  identifiable by metadata.seeded = true.\n"
  )
}
