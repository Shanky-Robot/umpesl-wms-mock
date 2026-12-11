/**
 * Unit tests — Permission matrix ↔ Cerbos policy alignment
 * Ref: CLAUDE.md authorization rules; F4.1 §10, SC-3.
 *
 * The matrix UI and the Cerbos policies are two halves of one contract joined
 * only by string equality: a policy checks
 * `P.attr.custom_permissions.<resource>.<action>`, and the matrix is what lets
 * an administrator set that flag.
 *
 * A mismatch does NOT error. The permission simply becomes ungrantable and the
 * rule that depends on it denies everyone except `super_admin` — which looks
 * like working software right up until a non-admin uses it. That silence is why
 * this is a test rather than a convention.
 */

import { MODULE_DEFINITIONS } from "../module-actions"
import { MODULE_POLICIES } from "../../../lib/cerbos/policy-registry"

/** `P.attr.custom_permissions.<resource>.<action> == true` */
const PERMISSION_EXPR = /custom_permissions\.([a-z_]+)\.([a-z_]+)\s*==\s*true/g

interface PolicyRule {
  condition?: { match?: unknown }
}

/**
 * Every `custom_permissions.<resource>.<action>` a policy reads, found by
 * scanning the serialized condition expressions.
 *
 * Deliberately textual: conditions nest arbitrarily (`all.of`, `any.of`), and a
 * structural walk would need updating every time a policy grows a new shape.
 * What matters here is only which flags are consulted anywhere.
 */
function permissionsReadBy(policy: {
  rules?: PolicyRule[]
  fieldPolicy?: { rules?: PolicyRule[] }
}): Set<string> {
  const found = new Set<string>()
  const source = JSON.stringify([
    ...(policy.rules ?? []),
    ...(policy.fieldPolicy?.rules ?? []),
  ])

  for (const [, resource, action] of source.matchAll(PERMISSION_EXPR)) {
    found.add(`${resource}.${action}`)
  }
  return found
}

/** Every `<resource>.<action>` an administrator can switch on in the UI. */
function grantableActions(): Set<string> {
  const grantable = new Set<string>()
  for (const module of MODULE_DEFINITIONS) {
    for (const action of module.actions) {
      grantable.add(`${module.id}.${action.id}`)
    }
  }
  return grantable
}

describe("permission matrix ↔ Cerbos policies", () => {
  it("makes every permission a policy depends on grantable", () => {
    const grantable = grantableActions()
    const missing: string[] = []

    for (const { policy } of MODULE_POLICIES) {
      for (const permission of permissionsReadBy(policy)) {
        // Only resources the matrix claims to cover: a policy for a resource
        // with no matrix entry at all is a separate, louder problem, asserted
        // below for the F4.1 set.
        const [resource] = permission.split(".")
        const covered = MODULE_DEFINITIONS.some((m) => m.id === resource)

        if (covered && !grantable.has(permission)) {
          missing.push(permission)
        }
      }
    }

    expect(missing).toEqual([])
  })

  it("exposes every F4.1 distribution resource in the matrix", () => {
    // These shipped API-first. Without a matrix entry the API works for
    // super_admin and silently denies everyone else, with no way to fix it
    // from the console.
    const required = [
      "location_profile",
      "vendor_item",
      "indent",
      "grn",
      "stock_movement",
      "reorder_rule",
    ]

    const present = MODULE_DEFINITIONS.map((m) => m.id)
    expect(present).toEqual(expect.arrayContaining(required))
  })

  it("offers no action the policies never read", () => {
    // The reverse direction: a switch that grants nothing is worse than a
    // missing one, because it looks like it worked.
    const readByPolicies = new Set<string>()
    for (const { policy } of MODULE_POLICIES) {
      for (const permission of permissionsReadBy(policy)) {
        readByPolicies.add(permission)
      }
    }

    const distributionResources = new Set([
      "location_profile",
      "vendor_item",
      "indent",
      "grn",
      "stock_movement",
      "reorder_rule",
    ])

    const inert: string[] = []
    for (const module of MODULE_DEFINITIONS) {
      if (!distributionResources.has(module.id)) {
        continue
      }
      for (const action of module.actions) {
        const key = `${module.id}.${action.id}`
        if (!readByPolicies.has(key)) {
          inert.push(key)
        }
      }
    }

    expect(inert).toEqual([])
  })

  it("gives every distribution action a label and a description", () => {
    // The matrix is where someone decides who can move stock. An unlabelled
    // switch gets granted by guesswork.
    for (const module of MODULE_DEFINITIONS) {
      if (module.category !== "Distribution") {
        continue
      }
      for (const action of module.actions) {
        expect(action.label.length).toBeGreaterThan(0)
        expect(action.description.length).toBeGreaterThan(0)
      }
    }
  })
})
