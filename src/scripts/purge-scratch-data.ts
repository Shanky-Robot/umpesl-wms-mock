/**
 * Remove test residue — smoke-run leftovers and hand-made debugging records.
 *
 * Run with: npx medusa exec ./src/scripts/purge-scratch-data.ts
 *
 * **Different job from `purge-distribution-demo`.** That script removes the
 * MARKED demo dataset, which is designed to be removed and identifies itself.
 * This removes things nobody intended to keep: locations called
 * "SMOKE Warehouse 1786087821944", items named after timestamps, vendors
 * created to prove a workflow ran. They carry no marker, because whoever made
 * them was not planning to.
 *
 * **So the match is by name pattern, and the patterns are narrow on purpose.**
 * A broad "looks like test data" rule would eventually delete something real.
 * Every pattern here matches a naming scheme a script produced, never one a
 * person would type.
 *
 * Refuses to run in production. Nothing here is subtle enough to be safe there.
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { POM_MODULE } from "../modules/pom"

/**
 * SKUs a script generated. `SMOKE-...` and `PORCPT-...` are followed by an
 * epoch timestamp; the two named items were created by hand while debugging
 * the inventory port and the catalogue screen.
 */
const SCRATCH_SKU_PATTERNS = ["SMOKE-%", "SMOKE-COLD-%", "PORCPT-%"]
const SCRATCH_SKU_EXACT = ["TEST-001", "MANGO-500gm"]

/** Locations and vendors the smoke scripts created, all prefixed. */
const SCRATCH_NAME_PATTERN = "SMOKE %"

export default async function purgeScratchData(
  container: MedusaContainer
): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to purge scratch data on a production system")
  }

  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  const pom = registry.resolve(POM_MODULE)
  const knex = registry.resolve("__pg_connection__")

  // ── Find what we are removing, and say so before doing it ─────────────────

  const items = await knex("inventory_item")
    .select("id", "sku")
    .where((builder: {
      orWhere: (...args: unknown[]) => unknown
      orWhereIn: (...args: unknown[]) => unknown
    }) => {
      for (const pattern of SCRATCH_SKU_PATTERNS) {
        builder.orWhere("sku", "like", pattern)
      }
      builder.orWhereIn("sku", SCRATCH_SKU_EXACT)
    })

  const locations = await knex("stock_location")
    .select("id", "name")
    .where("name", "like", SCRATCH_NAME_PATTERN)

  const vendors = await knex("vendor")
    .select("id", "name")
    .where("name", "like", SCRATCH_NAME_PATTERN)

  const itemIds = items.map((row: { id: string }) => row.id)
  const locationIds = locations.map((row: { id: string }) => row.id)
  const vendorIds = vendors.map((row: { id: string }) => row.id)

  console.log(
    `\nFound ${items.length} item(s), ${locations.length} location(s), ` +
      `${vendors.length} vendor(s)\n`
  )

  if (itemIds.length === 0 && locationIds.length === 0 && vendorIds.length === 0) {
    console.log("Nothing to purge.")
    return
  }

  for (const row of items.slice(0, 8)) {
    console.log(`  item     ${row.sku}`)
  }
  if (items.length > 8) {
    console.log(`  … and ${items.length - 8} more items`)
  }

  // ── The ledger ────────────────────────────────────────────────────────────
  //
  // Append-only at the database layer (SC-4), and that applies here too. The
  // guard comes off, the delete is scoped to the scratch items and locations,
  // and the guard goes back on in a `finally` so an interrupted run cannot
  // leave the table writable.
  const movementsDeleted = await knex.transaction(
    async (trx: typeof knex) => {
      await trx.raw(
        `alter table "stock_movement" disable trigger "stock_movement_append_only"`
      )
      try {
        const result = await trx.raw(
          `delete from stock_movement
            where inventory_item_id = any(?) or location_id = any(?)`,
          [itemIds, locationIds]
        )
        return Number(result.rowCount ?? 0)
      } finally {
        await trx.raw(
          `alter table "stock_movement" enable trigger "stock_movement_append_only"`
        )
      }
    }
  )
  console.log(`\n  ${movementsDeleted} ledger movement(s)`)

  // ── Everything pointing at them ───────────────────────────────────────────

  const levels = await knex("inventory_level")
    .whereIn("inventory_item_id", itemIds)
    .orWhereIn("location_id", locationIds)
    .del()
  console.log(`  ${levels} inventory level(s)`)

  const demand = await knex("item_daily_demand")
    .whereIn("inventory_item_id", itemIds)
    .orWhereIn("location_id", locationIds)
    .del()
  console.log(`  ${demand} demand projection row(s)`)

  const suggestions = await knex("reorder_suggestion")
    .whereIn("inventory_item_id", itemIds)
    .orWhereIn("location_id", locationIds)
    .del()
  console.log(`  ${suggestions} reorder suggestion(s)`)

  const mappings = await knex("vendor_item")
    .whereIn("inventory_item_id", itemIds)
    .orWhereIn("vendor_id", vendorIds)
    .del()
  console.log(`  ${mappings} vendor mapping(s)`)

  const rules = await knex("reorder_rule")
    .whereIn("inventory_item_id", itemIds)
    .orWhereIn("location_id", locationIds)
    .del()
  console.log(`  ${rules} reorder rule(s)`)

  const profiles = await knex("item_profile")
    .whereIn("inventory_item_id", itemIds)
    .del()
  console.log(`  ${profiles} item profile(s)`)

  const locationProfiles = await knex("location_profile")
    .whereIn("stock_location_id", locationIds)
    .del()
  console.log(`  ${locationProfiles} location profile(s)`)

  // ── The records themselves ────────────────────────────────────────────────

  if (itemIds.length) {
    await knex("inventory_item").whereIn("id", itemIds).del()
  }
  if (locationIds.length) {
    await knex("stock_location").whereIn("id", locationIds).del()
  }
  if (vendorIds.length) {
    await knex("vendor").whereIn("id", vendorIds).del()
  }

  console.log(
    `  ${items.length} item(s), ${locations.length} location(s), ` +
      `${vendors.length} vendor(s)\n`
  )

  // Nothing should reference a deleted location any more. Checked rather than
  // assumed, because a dangling reference here surfaces later as an empty row
  // in a screen with no explanation for why.
  const orphans = await knex("inventory_level")
    .whereIn("location_id", locationIds)
    .count("* as count")
  console.log(
    `✓ Purged. ${Number(orphans[0]?.count ?? 0)} dangling level(s) remain.`
  )

  void pom
}
