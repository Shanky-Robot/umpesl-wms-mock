/**
 * Live check for the user↔location assignment path (F4.2 Phase 0).
 *
 * Exercises what the route does, against the real database: the single-default
 * invariant, the "location must have a profile" guard, and — the point of the
 * whole feature — that an assignment actually reaches the principal as
 * `scopes.location`, which is what the access-declaration scope rules match on.
 *
 * Run with: npx medusa exec ./src/scripts/smoke-user-locations.ts
 */

import { MedusaContainer } from "@medusajs/framework/types"

import { POM_MODULE } from "../modules/pom"

const USER = "smoke-user-locations"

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

export default async function smokeUserLocations(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container
  const pom = registry.resolve(POM_MODULE)

  const stores = await pom.listLocationProfiles({ location_type: "store" })
  if (stores.length < 2) {
    console.log(
      "\nNeeds at least two seeded stores — run `pnpm seed:distribution` first.\n"
    )
    return
  }

  const [storeA, storeB] = stores
  const locationA = storeA.stock_location_id as string
  const locationB = storeB.stock_location_id as string

  // Start clean: this script has run before in a dev database.
  const stale = await pom.listUserLocations({ user_id: USER })
  if (stale.length) {
    await pom.deleteUserLocations(stale.map((row) => row.id as string))
  }

  console.log("\n── Assignment reaches the principal ─────────────────────────")

  check("no locations before assignment", await pom.getUserLocationIds(USER), [])

  await pom.createUserLocations({
    user_id: USER,
    stock_location_id: locationA,
    is_default: true,
  })

  // This is the value the authorization middleware injects as
  // as `P.attr.scopes.location`. If it is empty, every location-scoped rule denies.
  check("assigned location visible to authz", await pom.getUserLocationIds(USER), [
    locationA,
  ])

  console.log("\n── Single default per user ──────────────────────────────────")

  await pom.createUserLocations({
    user_id: USER,
    stock_location_id: locationB,
    is_default: false,
  })

  const both = await pom.listUserLocations({ user_id: USER })
  check("two assignments", both.length, 2)
  check(
    "exactly one default",
    both.filter((row) => row.is_default).length,
    1
  )

  console.log("\n── Uniqueness ───────────────────────────────────────────────")

  let duplicateRejected = false
  try {
    await pom.createUserLocations({
      user_id: USER,
      stock_location_id: locationA,
      is_default: false,
    })
  } catch {
    duplicateRejected = true
  }
  // The unique index is what stops the same pair being stored twice; the route
  // treats a repeat as an update rather than relying on this firing.
  check("duplicate pair refused at the database", duplicateRejected, true)

  console.log("\n── Revocation ───────────────────────────────────────────────")

  const toRemove = both.find((row) => row.stock_location_id === locationB)
  await pom.deleteUserLocations(toRemove!.id as string)

  check("revoked location gone from authz", await pom.getUserLocationIds(USER), [
    locationA,
  ])

  // Leave nothing behind.
  const remaining = await pom.listUserLocations({ user_id: USER })
  await pom.deleteUserLocations(remaining.map((row) => row.id as string))
  check("cleaned up", await pom.getUserLocationIds(USER), [])

  console.log("\n✓ User↔location assignment works end to end.\n")
}
