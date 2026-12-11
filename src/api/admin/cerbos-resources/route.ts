/**
 * GET /admin/cerbos-resources — enumerate every Cerbos resource kind known
 * to the system, with the actions admins can attach to it.
 *
 * Drives the "Required access" dropdown in the Add notification modal so
 * admins pick a real resource:action pair instead of typing a free string.
 * Whenever a new module adds itself to MODULE_POLICIES (the central
 * registry), it shows up here automatically — no UI code change needed.
 * That's what keeps the 2-minute promise honest.
 *
 * Filtering applied:
 *   - Skip resourceKind starting with "field:" — those are field-level
 *     access policies, not the resource-level gate we want here.
 *   - Skip wildcard "*" actions in the returned list — they're admin-only
 *     superpowers, not something to assign as a notification gate.
 *
 * Response shape:
 *   { resources: [{ kind, label, actions: [{ name, label }] }, ...] }
 *
 * Auth: super_admin (set in middlewares to match the org-defaults route's
 * existing guard).
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { MODULE_POLICIES } from "../../../lib/cerbos/policy-registry"

 
export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  const resources = MODULE_POLICIES.map(({ policy }) => {
    const kind = policy.resourceKind
    // Skip field-level policies — they're a different layer.
    if (kind.startsWith("field:")) return null

    // Collect every unique action mentioned across the policy's rules,
    // skipping the wildcard. Order: alphabetical for stable UI rendering.
    const actionSet = new Set<string>()
    for (const rule of policy.rules ?? []) {
      for (const action of rule.actions ?? []) {
        if (action === "*") continue
        actionSet.add(action)
      }
    }
    const actions = Array.from(actionSet)
      .sort()
      .map((name) => ({ name, label: humaniseAction(name) }))

    return {
      kind,
      label: humaniseKind(kind),
      actions,
    }
  }).filter((r): r is NonNullable<typeof r> => r !== null)

  res.json({ resources })
}

// "purchase_order" → "Purchase order"
function humaniseKind(kind: string): string {
  const cleaned = kind.replace(/[_.-]+/g, " ")
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

// "read" → "Read", "list" → "List"
function humaniseAction(action: string): string {
  return action.charAt(0).toUpperCase() + action.slice(1)
}
