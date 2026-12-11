/**
 * Live check for the routes F4.2 Phase 1 screens depend on.
 *
 * The two added in this phase — `GET /admin/grns/:id` and
 * `POST /admin/indents/:id/cancel` — did not exist when the screens were written
 * against them. This exercises the service calls behind each, plus the reads the
 * pages perform on load, so a missing method surfaces here rather than as a blank
 * page in the browser.
 *
 * Run with: npx medusa exec ./src/scripts/smoke-ui-routes.ts
 */

import { MedusaContainer } from "@medusajs/framework/types"

import { POM_MODULE } from "../modules/pom"
import { IndentStatus } from "../modules/pom/models/indent"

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

export default async function smokeUiRoutes(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container
  const pom = registry.resolve(POM_MODULE)

  console.log("\n── Indent list + detail reads (the /indents pages) ──────────")

  const indents = await pom.listIndents({}, { take: 5 })
  check("indent list readable", indents.length > 0, true)

  const indent = indents[0]
  const detail = await pom.retrieveIndent(indent.id as string)
  const detailLines = await pom.listIndentLines({ indent_id: indent.id })
  check("indent detail readable", Boolean(detail.indent_number), true)
  check("indent lines readable", detailLines.length > 0, true)

  // The detail page renders requested and approved side by side, and must be
  // able to tell "not yet decided" (null) from "approved zero". Checked against
  // a DRAFT: an approved indent legitimately has numbers in that column.
  const [draft] = await pom.listIndents({ status: IndentStatus.DRAFT }, { take: 1 })
  if (draft) {
    const draftLines = await pom.listIndentLines({ indent_id: draft.id })
    check(
      "undecided approval is null, not 0",
      draftLines.every((line) => line.quantity_approved === null),
      true
    )
  } else {
    console.log("  – no draft indents to check the null-approval case against")
  }

  console.log("\n── GET /admin/grns/:id (new) ────────────────────────────────")

  const grns = await pom.listGrns({}, { take: 5 })
  if (grns.length === 0) {
    console.log("  – no GRNs yet; run the distribution smoke first for full cover")
  } else {
    const grn = await pom.retrieveGrn(grns[0].id as string)
    const grnLines = await pom.listGrnLines({ grn_id: grns[0].id })
    check("grn detail readable", Boolean(grn.grn_number), true)
    check("grn lines readable", grnLines.length > 0, true)
  }

  console.log("\n── POST /admin/indents/:id/cancel (new) ─────────────────────")

  // Cancel a throwaway draft rather than seeded data, so the demo stays intact.
  const stores = await pom.listLocationProfiles({ location_type: "store" })
  const warehouses = await pom.listLocationProfiles({
    location_type: "warehouse",
  })
  const item = detailLines[0].inventory_item_id as string

  const throwaway = await pom.createIndentWithLines({
    store_location_id: stores[0].stock_location_id as string,
    warehouse_location_id: warehouses[0].stock_location_id as string,
    requested_by: "smoke-ui-routes",
    notes: "cancel path check",
    lines: [{ inventory_item_id: item, quantity_requested: 1 }],
  })

  await pom.updateIndentStatus(throwaway.id, IndentStatus.CANCELLED)
  const cancelled = await pom.retrieveIndent(throwaway.id)
  check("draft cancels", cancelled.status, IndentStatus.CANCELLED)

  // ...and cannot be cancelled twice, which is what makes the button's status
  // guard more than decoration.
  let secondCancelRefused = false
  try {
    await pom.updateIndentStatus(throwaway.id, IndentStatus.CANCELLED)
  } catch {
    secondCancelRefused = true
  }
  check("already-cancelled indent refuses cancel", secondCancelRefused, true)

  console.log("\n── User↔location assignment (the SC-1 switch) ───────────────")

  const assignments = await pom.listUserLocations({}, { take: 1 })
  check("user_location table queryable", Array.isArray(assignments), true)

  console.log("\n✓ Every route the Phase 1 screens call is backed.\n")
}
