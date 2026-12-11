/**
 * Diagnose why a user's Cerbos check on a notification permission map entry
 * comes back DENY. Prints the principal we'd send + the decision + reason.
 *
 * Usage:
 *   pnpm exec medusa exec ./scripts/debug-cerbos-check.ts <userId> <resource> <action>
 *   pnpm exec medusa exec ./scripts/debug-cerbos-check.ts user_... purchase_order read
 */

import type { ExecArgs } from "@medusajs/framework/types"
import { cerbosService } from "../src/services/cerbos"
import { UAM_MODULE } from "@cortex/uam"

export default async function debugCerbosCheck({ container, args }: ExecArgs) {
  const [userId, resource, action] = args ?? []
  if (!userId || !resource || !action) {
    console.error("Usage: medusa exec ./scripts/debug-cerbos-check.ts <userId> <resource> <action>")
    process.exit(1)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const uam = container.resolve(UAM_MODULE) as any

  const [roleNames, attrs, customPerms] = await Promise.all([
    uam.getUserRoleNames(userId),
    uam.getUserAttributes(userId),
    uam.getUserPermissions(userId),
  ])

  console.log("\n==== Principal we'd send to Cerbos ====")
  console.log("user id:        ", userId)
  console.log("roles:          ", roleNames)
  console.log("attributes:     ", JSON.stringify(attrs, null, 2))
  console.log("customPermissions:", JSON.stringify(customPerms, null, 2))
  console.log("\n==== Cerbos check ====")
  console.log("resource:       ", resource)
  console.log("action:         ", action)

  // Deep-clean (strip undefineds at all depths) — protobuf converter chokes
  // on undefined values, JSON round-trip is the simplest workaround.
  const clean = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T

  const result = await cerbosService.checkPermissionWithContext({
    principalId: userId,
    principalRoles: [...roleNames, "user"],
    principalAttributes: clean(attrs),
    resource,
    resourceId: "*",
    resourceAttributes: {},
    action,
    customPermissions: customPerms ? clean(customPerms) : undefined,
    conditions: undefined,
    delegation: undefined,
  })

  console.log("\n==== Decision ====")
  console.log(JSON.stringify(result, null, 2))
}
