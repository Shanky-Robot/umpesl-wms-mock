/**
 * Guard: every grantable permission must map to a Cerbos rule that can allow it.
 *
 * `check:policies` proves a policy EXISTS. It does not prove the policy can ever
 * say yes. The permission matrix (`MODULE_DEFINITIONS`) is what an administrator
 * actually clicks, and nothing has connected the two: an action offered there
 * with no corresponding rule is stored in UAM, passes `ModuleGate` — which reads
 * UAM, not Cerbos — and is then refused by the API on every request. The user
 * sees a page that loads and then fails, and the grant looks correct everywhere
 * an administrator would think to look.
 *
 * That is not hypothetical. `stock_movement.read`, `indent.read` and `grn.read`
 * were all grantable while no rule could allow them on a list request (F4.1
 * SC-1), and the `document` policy shipped as a bare module-default re-export
 * missing the `dynamic_*` rules every other resource carried.
 *
 * Run: `pnpm check:policy-satisfiability`
 *
 * @module
 */

import { MODULE_DEFINITIONS } from "../admin/config/module-actions"
import { MODULE_POLICIES } from "../lib/cerbos/policy-registry"

/** A rule as declared in a module policy. */
interface DeclaredRule {
  name?: string
  actions?: string[]
  effect?: string
  condition?: unknown
}

/** One grantable action with no rule that could allow it. */
interface Unsatisfiable {
  resource: string
  action: string
  actionLabel: string
}

/**
 * A permission key a rule's condition requires that the matrix never offers.
 *
 * The mirror image of an unsatisfiable action: the rule exists and names the
 * right action, but it is gated on `custom_permissions.<resource>.<key>` for a
 * key no administrator can grant, so the rule can never fire.
 */
interface UngrantableCondition {
  resource: string
  ruleName: string
  requiredKey: string
}

/**
 * Actions offered in the matrix that are deliberately not Cerbos actions.
 *
 * These are UAM-layer concepts consumed by application code rather than the
 * PDP, so the absence of a matching rule is correct and must not fail the build.
 */
const NON_CERBOS_ACTIONS = new Set<string>([])

/**
 * Resources whose matrix entry is intentionally not backed by a resource policy.
 *
 * Keep this empty unless a resource is genuinely enforced elsewhere; every entry
 * is a hole in the guard, so each one needs a reason in the comment above it.
 */
const EXEMPT_RESOURCES = new Set<string>([])

/**
 * Collect the action names a policy's ALLOW rules can grant.
 *
 * A rule listing `"*"` grants every action, so the resource is reported as
 * fully covered. DENY rules are ignored: they can only ever narrow a decision,
 * so they never make an action reachable.
 *
 * @param rules - The policy's declared rules.
 * @returns The set of grantable action names, or `"*"` when any rule is a wildcard.
 */
function grantableActions(rules: DeclaredRule[]): Set<string> | "*" {
  const actions = new Set<string>()
  for (const rule of rules) {
    if (rule.effect && rule.effect !== "EFFECT_ALLOW") {
      continue
    }
    for (const action of rule.actions ?? []) {
      if (action === "*") {
        return "*"
      }
      actions.add(action)
    }
  }
  return actions
}

/**
 * Find every `custom_permissions.<resource>.<key>` a rule's condition requires.
 *
 * Conditions are nested match trees, so the whole rule is serialised and
 * scanned rather than walked: the guard only needs the set of keys mentioned,
 * and a structural walk would have to track every match combinator to find them.
 *
 * @param rule - The rule whose condition should be scanned.
 * @returns The permission keys the condition reads, per resource.
 */
function requiredPermissionKeys(
  rule: DeclaredRule,
): { resource: string; key: string }[] {
  if (!rule.condition) {
    return []
  }
  const serialised = JSON.stringify(rule.condition)
  const pattern = /custom_permissions\.([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)/g
  const found: { resource: string; key: string }[] = []
  let match: RegExpExecArray | null
  while ((match = pattern.exec(serialised)) !== null) {
    found.push({ resource: match[1], key: match[2] })
  }
  return found
}

/**
 * Cross-check the permission matrix against the declared Cerbos policies.
 *
 * @returns Every grantable action with no ALLOW rule that names it.
 */
function findUnsatisfiable(): {
  unsatisfiable: Unsatisfiable[]
  ungrantable: UngrantableCondition[]
} {
  const policyByResource = new Map<string, DeclaredRule[]>()
  for (const entry of MODULE_POLICIES) {
    const policy = entry.policy as unknown as {
      resourceKind: string
      rules?: DeclaredRule[]
    }
    policyByResource.set(policy.resourceKind, policy.rules ?? [])
  }

  const findings: Unsatisfiable[] = []
  const ungrantable: UngrantableCondition[] = []
  // Every action an administrator can actually grant, per resource.
  const grantableKeys = new Map<string, Set<string>>(
    MODULE_DEFINITIONS.map((mod) => [
      mod.id,
      new Set(mod.actions.map((a) => a.id)),
    ]),
  )

  for (const mod of MODULE_DEFINITIONS) {
    if (EXEMPT_RESOURCES.has(mod.id)) {
      continue
    }

    const rules = policyByResource.get(mod.id)
    if (!rules) {
      // No resource policy at all. `check:policies` covers a module with no
      // policy file; this catches a matrix entry naming a resource kind that
      // no policy declares — usually a typo between the two.
      for (const action of mod.actions) {
        if (NON_CERBOS_ACTIONS.has(action.id)) continue
        findings.push({
          resource: mod.id,
          action: action.id,
          actionLabel: action.label,
        })
      }
      continue
    }

    // A rule gated on a permission key the matrix never offers can never fire,
    // however correct its action list looks.
    for (const rule of rules) {
      if (rule.effect && rule.effect !== "EFFECT_ALLOW") continue
      for (const required of requiredPermissionKeys(rule)) {
        const offered = grantableKeys.get(required.resource)
        if (offered && !offered.has(required.key)) {
          ungrantable.push({
            resource: mod.id,
            ruleName: rule.name ?? "(unnamed)",
            requiredKey: `${required.resource}.${required.key}`,
          })
        }
      }
    }

    const grantable = grantableActions(rules)
    if (grantable === "*") {
      continue
    }

    for (const action of mod.actions) {
      if (NON_CERBOS_ACTIONS.has(action.id)) continue
      if (!grantable.has(action.id)) {
        findings.push({
          resource: mod.id,
          action: action.id,
          actionLabel: action.label,
        })
      }
    }
  }

  return { unsatisfiable: findings, ungrantable }
}

const { unsatisfiable: findings, ungrantable } = findUnsatisfiable()
const pad = "    "

if (findings.length === 0 && ungrantable.length === 0) {
  console.log(
    "✓ Policy satisfiability check PASSED — every grantable permission has a Cerbos rule that can allow it.",
  )
  process.exit(0)
}

const total = findings.length + ungrantable.length
console.error(
  `
✗ Policy satisfiability check FAILED (${total} problem${
    total === 1 ? "" : "s"
  }):
`,
)

if (ungrantable.length > 0) {
  console.error(`${pad}Rules gated on a permission nobody can grant:
`)
  for (const item of ungrantable) {
    console.error(
      `${pad}  ✗ ${item.resource}: rule "${item.ruleName}" requires ` +
        `custom_permissions.${item.requiredKey}`,
    )
  }
  console.error(
    `
${pad}That key is not offered in MODULE_DEFINITIONS, so the rule can never` +
      `
${pad}fire. Either add the action to the matrix or correct the condition.
`,
  )
}

if (findings.length > 0) {
  console.error(`${pad}Grantable actions with no rule that names them:
`)
}

const byResource = new Map<string, Unsatisfiable[]>()
for (const finding of findings) {
  const bucket = byResource.get(finding.resource) ?? []
  bucket.push(finding)
  byResource.set(finding.resource, bucket)
}

for (const [resource, items] of byResource) {
  console.error(`${pad}${resource}`)
  for (const item of items) {
    console.error(`${pad}  ✗ ${item.action}  ("${item.actionLabel}")`)
  }
  console.error("")
}

if (findings.length > 0) {
  console.error(
    "These actions are offered in the permission matrix but no ALLOW rule" +
      " names them, so granting one has no effect: it is stored in UAM,\n" +
      "passes ModuleGate (which reads UAM, not Cerbos) and is then refused\n" +
      "by the API on every request. Either add a rule to the resource\n" +
      "policy, or remove the action from MODULE_DEFINITIONS.\n",
  )
}
process.exit(1)
