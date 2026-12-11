/**
 * Notifications boot loader (Epic E cutover).
 *
 * The `@medusajs/notifications` plugin owns the notify() pipeline, the Cerbos
 * filter, the Bridge, and the admin UI — but two things are consumer-specific
 * by design and must be registered here at boot (a Medusa plugin can't own a
 * top-level loader):
 *
 *   1. The event → Cerbos-permission map — references THIS app's resource kinds
 *      (`purchase_order`, `inventory_item`, `user`). SAFE-DEFAULT: any event not
 *      registered here delivers to zero recipients, so this list must be
 *      complete (it covers every event our notify-* subscribers fire).
 *      Events may ALSO be defined in `notification_event` rows and registered
 *      below without a deploy; those are constrained to the Cerbos bindings
 *      derived from MODULE_POLICIES, and this map wins on conflict.
 *   2. Registering the Novu Bridge URL (idempotent; silent only when NO NOVU_*
 *      is set — partial config warns and is reported by the health endpoint).
 *
 * Migrated verbatim from the retired `lib/notification-permission-map.ts`.
 */

import type { MedusaContainer } from "@medusajs/framework/types"
import {
  registerEventPermissions,
  registerEventsFromDb,
  registerNotificationBridge,
  registerPermittedResources,
} from "@cortex/notifications"

import { MODULE_POLICIES } from "../lib/cerbos/policy-registry"
import { env } from "../lib/env"

/**
 * The registration itself. Exported so `ensureNotificationsRegistered()` can
 * drive it from the subscribers — Medusa never runs this file as a loader
 * (see the note on the default export at the bottom).
 */
export async function registerNotifications({
  container,
}: {
  container: MedusaContainer
}): Promise<void> {
  registerEventPermissions({
    // ── Inventory ────────────────────────────────────────────────────────────
    "inventory.low_stock": {
      label: "Low stock",
      defaultType: "system",
      // `inventory_item` is NOT a Cerbos resource kind — no policy declares it,
      // so every check returned EFFECT_DENY (verified against live Cerbos) and
      // the fan-out resolved to zero recipients. `item_profile` is the
      // item-level master-data gate: "can this admin see this SKU?".
      cerbosResource: { kind: "item_profile", action: "read" },
      source: "event-bus",
      domain: "Inventory",
    },

    // ── Mentions / comments ──────────────────────────────────────────────────
    "user.mentioned": {
      label: "You were mentioned",
      defaultType: "comment",
      // Bypasses the Cerbos filter (the E.6 escape hatch), matching the
      // documented intent in CLAUDE.md: the actor has explicitly tagged this
      // recipient, and the notification carries a single mentionedUserId
      // rather than a fan-out, so there is no audience to filter. The deep
      // link still goes through normal API middleware, so a mention cannot
      // expose an entity the recipient can't open.
      //
      // Was `{ kind: "user", action: "read" }`, intended as a strict gate —
      // but `user` is NOT a Cerbos resource kind (no policy declares it), so
      // every check returned EFFECT_DENY (verified against live Cerbos) and
      // the event would have delivered to nobody once an emitter existed.
      cerbosResource: null,
      source: "event-bus",
      domain: "Team",
    },

    // ── Procurement ──────────────────────────────────────────────────────────
    "pom.purchase_order.created": {
      label: "Purchase order created",
      defaultType: "status",
      cerbosResource: { kind: "purchase_order", action: "read" },
      source: "event-bus",
      domain: "Procurement",
    },
    "pom.purchase_order.cancelled": {
      label: "Purchase order cancelled",
      defaultType: "status",
      cerbosResource: { kind: "purchase_order", action: "read" },
      source: "event-bus",
      domain: "Procurement",
    },

    // ── Mimir (AI Project Manager) ───────────────────────────────────────────
    // Ported from develop's `lib/notification-permission-map.ts` during the
    // Epic E merge: develop added these four entries to the file this loader
    // replaced, so they would otherwise have been lost with it. Fired from the
    // host hook handlers (event store + outbox → EventBus), hence
    // source "event-bus". Recipients must be able to read the FRD draft —
    // without these entries the `mimir-frd-ingested` subscriber early-returns
    // and silently drops every notification (the safe-default above).
    "mimir.frd.ingested": {
      label: "FRD ingested and ready for review",
      defaultType: "status",
      cerbosResource: { kind: "mimir_frd_draft", action: "read" },
      source: "event-bus",
      domain: "Mimir",
    },
    "mimir.frd.decomposed": {
      label: "FRD decomposition complete",
      defaultType: "status",
      cerbosResource: { kind: "mimir_frd_draft", action: "read" },
      source: "event-bus",
      domain: "Mimir",
    },
    "mimir.frd.committed": {
      label: "FRD tasks committed to ClickUp",
      defaultType: "status",
      cerbosResource: { kind: "mimir_frd_draft", action: "read" },
      source: "event-bus",
      domain: "Mimir",
    },
    "mimir.frd.failed": {
      label: "FRD processing failed",
      defaultType: "status",
      cerbosResource: { kind: "mimir_frd_draft", action: "read" },
      source: "event-bus",
      domain: "Mimir",
    },
  })

  // Cerbos bindings a DB-defined event may use. Operators can add events via
  // the registry without a deploy, but only pointing at a resource+action this
  // app has sanctioned — an arbitrary kind would change who receives the
  // notification. Anything outside this list is skipped and delivers to nobody.
  //
  // Derived from MODULE_POLICIES rather than hand-listed, with the same
  // filtering GET /admin/cerbos-resources applies: that endpoint populates the
  // "Required access" dropdown in the Add-notification modal, so a hand-kept
  // list here would let an admin pick a pair the UI offers and the loader then
  // silently skips. Deriving both from the policy registry keeps them in step,
  // and a new module's resources become available with no change to this file.
  registerPermittedResources(
    MODULE_POLICIES.flatMap(({ policy }) => {
      // Field-level policies are a different layer, not a recipient gate.
      if (policy.resourceKind.startsWith("field:")) return []
      const actions = new Set<string>()
      for (const rule of policy.rules ?? []) {
        for (const action of rule.actions ?? []) {
          // Wildcards are admin superpowers, never a notification gate.
          if (action === "*") continue
          actions.add(action)
        }
      }
      return [...actions].map((action) => ({
        kind: policy.resourceKind,
        action,
      }))
    }),
  )

  // Events defined in `notification_event`. Runs AFTER the code-defined map
  // above, which wins on conflict: a shipped event keeps its compiled binding.
  await registerEventsFromDb({ container })

  // Register the code-first Bridge with Novu (idempotent; no-ops without NOVU_*).
  // Pass the validated URL rather than letting the plugin read process.env —
  // `env.ts` supplies the default this app expects.
  await registerNotificationBridge({ container, novuApiUrl: env.NOVU_API_URL })
}

/**
 * Kept as the default export for the file's historical shape, but Medusa does
 * NOT auto-discover project-level loaders (see src/jobs/outbox-worker.ts:62 —
 * `outbox-bull-worker` and `stock-ledger` hit the same wall). Nothing calls
 * this. The real entry point is `ensureNotificationsRegistered()` in
 * src/lib/notifications-registration.ts, invoked from each notify-* subscriber.
 */
export default registerNotifications
