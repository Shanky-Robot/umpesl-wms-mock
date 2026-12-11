# Notifications — Adding a new event end-to-end

This guide explains how to add a notification for an action in a new (or existing) module. The system writes one row per (recipient × channel) into Medusa's native `notification` table — the stock admin bell drawer and the `/notifications` inbox both read from there. Novu remains the email/push delivery provider once those channels are enabled; in-app ("feed") delivery is fully Medusa-native after the F2.1 dispatch refactor.

> **Where the code lives (Epic E, shipped)** — the reusable pieces no longer live
> in `cortex-base/src/`. `notify()`, the Cerbos filter, the Bridge, the
> preferences API and the notifications admin UI are all owned by the
> **`@medusajs/notifications`** plugin; the registry / user-state / saved-view
> data modules are separate `@medusajs/notification-*` packages. cortex-base
> keeps only what is genuinely app-specific: the domain trigger subscribers, the
> boot loader, the Cerbos policies and the module registration in
> `medusa-config.ts`. The four steps below are unchanged in shape — only the
> import paths moved.

---

## The pipeline (what runs when an event fires)

```
Event emitted on Medusa event bus
        │
        ▼
Subscriber listens → resolves the entity → calls notify()
        │
        ▼
notify() pipeline (@medusajs/notifications → lib/notify.ts):
  Stage 1 — Actor exclusion          ← drops candidates.actorUserId
  Stage 2 — Org config (registry):
            · active === false       → short-circuit, return 0
            · audience_roles set     → drop recipients without matching role
  Stage 3 — Cerbos filter            ← keeps only users who can read the entity
                                       (skipped when cerbosResource is null)
  Stage 4 — Channel resolution per recipient:
            · event.default_channels ∩ config.available_channels
                                       ∩ PROVIDER_SUPPORTED_CHANNELS
            · locked_channels[ch] === "on"  → always deliver
            · locked_channels[ch] === "off" → never deliver
            · otherwise notification_preference per user decides
        │
        ▼
Modules.NOTIFICATION.createNotifications([{to, channel, template, data}, ...])
        │
        ▼
One row per (recipient × resolved channel):
  · channel "feed"  → admin bell drawer + /notifications inbox
  · channel "email" → Novu provider routes outbound mail
  · channel "push" / "sms" → future
```

Anyone dropped at any stage never sees the notification. The pipeline is "safe by default" — events with no permission-map entry reject everyone for Cerbos; events with no registry row fall back to single-channel `feed` delivery.

**Per-user scoping**: `GET /admin/notifications` is wrapped by a cortex-base middleware ([src/api/middlewares.ts](../src/api/middlewares.ts)) that injects `to=<req.auth_context.actor_id>` into `filterableFields`. So the bell + inbox naturally show only the calling user's rows, without `?to=` in the URL (which Medusa's validator rejects on purpose — the scope must come from auth).

---

## Step 1 — Emit the event from your module

> **PO reference:** event constant in [src/modules/pom/types.ts](../src/modules/pom/types.ts) (`POM_EVENTS.PO_CANCELLED`), emitted from the workflow step `emitCancelledEventStep` in [src/workflows/pom/cancel-po.ts](../src/workflows/pom/cancel-po.ts). Other PO emits live in [src/workflows/pom/create-purchase-order.ts](../src/workflows/pom/create-purchase-order.ts), [approve-po.ts](../src/workflows/pom/approve-po.ts), [record-delivery.ts](../src/workflows/pom/record-delivery.ts).

In your module's service, after the action that should notify someone, emit on the event bus:

```typescript
// src/modules/<your-module>/service.ts
import { Modules, MedusaService } from "@medusajs/framework/utils"

export class YourModuleService extends MedusaService<{ Thing }>({ Thing }) {
  async approveThing(thingId: string, approverId: string) {
    const thing = await this.updateThings({
      id: thingId,
      status: "approved",
      approved_by: approverId,
      approved_at: new Date(),
    })

    // Emit the event. Payload should include just the IDs/keys the
    // subscriber needs to fetch the entity — the subscriber re-reads
    // the full record itself (it sees fresher data than a stale event).
    const eventBus = this.__container__.resolve(Modules.EVENT_BUS)
    await eventBus.emit({
      name: "yourmodule.thing.approved",
      data: { id: thingId, approved_by: approverId },
    })

    return thing
  }
}
```

**Naming convention:** `<module>.<entity>.<verb>` — lowercase, dot-separated. Examples that already exist:
- `pom.purchase_order.created`
- `pom.purchase_order.cancelled`
- `inventory.low_stock`
- `user.mentioned`

---

## Step 2 — Register the event in the permission map

> **PO reference:** the `"pom.purchase_order.created"` and `"pom.purchase_order.cancelled"` entries in [src/loaders/notifications.ts](../src/loaders/notifications.ts) — both wire to `cerbosResource: { kind: "purchase_order", action: "read" }`, reusing the PO module's existing read policy.

Open [`src/loaders/notifications.ts`](../src/loaders/notifications.ts) and add an entry to the `registerEventPermissions({ ... })` call. **This is the single source of truth.** The settings UI, the org defaults UI, the audit-driven dispatcher, and the Cerbos filter all read from it.

The map is registered at boot rather than exported as a constant: a Medusa plugin can't own a top-level loader, and the entries name *this* app's Cerbos resource kinds (`purchase_order`, `inventory_item`, `mimir_frd_draft`), so they stay consumer-side by design.

> **Safe-default — read this before you skip it.** An event with no entry here delivers to **zero** recipients. It fails silently: the subscriber runs, `notify()` logs a warning, and nobody is notified. If your notification never arrives, check this map first.

```typescript
registerEventPermissions({
  // ... existing entries ...

  "yourmodule.thing.approved": {
    label: "Thing approved",                 // shown in settings UI
    defaultType: "status",                   // "comment" | "status" | "system"
    cerbosResource: {
      kind: "thing",                         // must match your module's resourceKind
      action: "read",                        // recipients need this action on the resource
    },
    source: "event-bus",                     // "event-bus" or "audit"
    domain: "YourDomain",                    // groups events in the settings UI
  },
})
```

Field-by-field:

| Field | Purpose |
|-------|---------|
| `label` | Display name in the settings matrix |
| `defaultType` | Drives the type chip (comment / status / system) in the popup |
| `cerbosResource` | The `(kind, action)` Cerbos checks for each candidate recipient. Pass `null` to bypass the Cerbos check entirely — reserved for events with no underlying entity (system announcements). Note: the action is almost always `"read"` — if a user can read the entity, they can be notified about it. |
| `source` | `"event-bus"` for events you emit explicitly (most cases). `"audit"` for events sourced from the audit log (no subscriber needed — the audit-driven dispatcher handles them automatically). |
| `domain` | Free-form string used to group events in the settings UI. Use the same string for related events. |

**Source = audit (advanced).** If your event corresponds 1:1 with an admin route mutation already covered by the audit middleware, you can set `source: "audit"` and skip Step 3 entirely. The audit-driven dispatcher will fire the notification when the audit row is written. See `src/subscribers/notify-from-audit.ts` for how it works. For everything else, leave `source: "event-bus"` and write a subscriber.

---

## Step 3 — Write the subscriber

> **PO reference:** [src/subscribers/notify-purchase-order-created.ts](../src/subscribers/notify-purchase-order-created.ts) (actor stored on a top-level column) and [src/subscribers/notify-purchase-order-cancelled.ts](../src/subscribers/notify-purchase-order-cancelled.ts) (actor stored inside `metadata`). Use whichever matches how your module stores the actor — always treat the entity as authoritative and the event payload as fallback.

Create `src/subscribers/notify-<event-name>.ts`. Pattern (using `pom.purchase_order.created` as a reference):

```typescript
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { YOUR_MODULE } from "../modules/yourmodule"
import {
  notify,
  getAllAdminUserIds,
  resolveActor,
  getEventPermissionEntry,
} from "@medusajs/notifications"
import { logger } from "../lib/logger"

const EVENT = "yourmodule.thing.approved"

export default async function notifyThingApproved({
  event,
  container,
}: SubscriberArgs<{ id: string; approved_by?: string }>) {
  // 1. Guard: only run if the registry says this event is event-bus sourced.
  //    If you flip the registry to `source: "audit"`, this subscriber goes idle.
  const entry = getEventPermissionEntry(EVENT)
  if (entry?.source !== "event-bus") return

  const thingId = event.data?.id
  if (!thingId) return

  try {
    // 2. Re-fetch the entity so the payload has fresh data.
    //    .catch(() => null) absorbs not-found errors (entity might have
    //    been deleted between emit and dispatch).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svc = container.resolve(YOUR_MODULE) as any
    const thing = await svc
      .retrieveThing(thingId, {
        select: ["id", "name", "status", "approved_by", "approved_at"],
      })
      .catch(() => null)

    if (!thing) {
      logger.warn(`[notify-thing-approved] Thing ${thingId} not found, skipping`)
      return
    }

    // 3. Resolve the actor for the title + actor info.
    //    Authoritative source is the entity field (approved_by here).
    //    Falls back to event payload if entity didn't store it.
    const actorUserId =
      (thing.approved_by as string | undefined) ?? event.data?.approved_by
    const actor = await resolveActor(container, actorUserId)
    const actorName = actor?.name

    // 4. Build the candidate recipient list. Phase 1 = all admins; the
    //    Cerbos filter narrows this to "users who can read this thing".
    //    Replace with role-scoped queries later.
    const adminIds = await getAllAdminUserIds(container)

    // 5. Trigger the notification through the 4-stage pipeline.
    await notify({
      event: EVENT,
      payload: {
        thingId: thing.id,
        name: thing.name,
        status: thing.status,
        approvedAt: thing.approved_at,
        deepLink: `/things/${thing.id}`,    // ← /<plural-entity>/<id>, NOT /admin/...
        title: actorName
          ? `${actorName} approved ${thing.name}`
          : `${thing.name} approved`,
        description: `${thing.name} is now approved`,
        actor: actor
          ? { name: actor.name, initials: actor.initials }
          : undefined,
      },
      candidates: {
        userIds: adminIds,
        actorUserId,               // pipeline drops this user (no self-notify)
        entityId: thing.id,        // Cerbos check uses this as resource id
      },
      container,
    })
  } catch (error) {
    logger.error(
      `[notify-thing-approved] failed for ${thingId}: ${(error as Error).message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: EVENT,
}
```

**Key payload fields the popup expects:**

| Field | Used for |
|-------|----------|
| `title` | First line — bold actor + description |
| `description` | The preview box below the title |
| `deepLink` | Where the notification routes when clicked. Format: `/<plural-entity>/<id>`. **Do not prefix with `/admin/`** — that's the server API namespace, not the dashboard route |
| `actor.name`, `actor.initials` | Bolded name + avatar fallback in the row |
| Anything else | Available in the Novu workflow template if you want to render it |

**Self-notify prevention** is automatic — pass the actor's user_id as `candidates.actorUserId` and the pipeline drops them.

---

## Step 4 — Create the Novu workflow

> **PO reference:** the Novu dashboard at http://localhost:4000 already has `pom-purchase-order-created` and `pom-purchase-order-cancelled` workflows. Both have a single In-App step bound to `{{payload.title}}` / `{{payload.description}}` / `{{payload.deepLink}}`. Open one as a template before creating yours.

The dispatcher derives the Novu workflow id from the event id via `workflowIdFor()` (dots & underscores → hyphens):

| Event id | Workflow id |
|----------|-------------|
| `yourmodule.thing.approved` | `yourmodule-thing-approved` |
| `pom.purchase_order.created` | `pom-purchase-order-created` |

In the Novu dashboard at **http://localhost:4000**:

1. **Workflows → Create workflow** (or duplicate an existing one and rename).
2. **Identifier** must be exactly the kebab-cased event id. Friendly name can be anything.
3. Add an **In-App** step. Set:
   - **Subject**: `{{payload.title}}`
   - **Body**: `{{payload.description}}`
   - **Redirect URL**: `{{payload.deepLink}}`
4. Reference any other payload field with `{{payload.<fieldName>}}` (e.g. `{{payload.actor.name}}`, `{{payload.thingId}}`).
5. **Update / Publish** the workflow.

You can add Email, Push, Slack, etc. steps to the same workflow later — Novu handles channel preferences per subscriber. Phase 1 only ships in-app.

**Verify:** trigger the event from your module. Watch:

```bash
docker logs cortex-base-medusa-dev -f --tail 0 | grep -iE "notify-|pipeline"
```

Expected output:
```
[novu] yourmodule.thing.approved pipeline: candidates=N → afterActor=N-1 → afterCerbos=M → afterOrgConfig=M → delivered=M
```

A `404` from Novu means the workflow id doesn't match — fix the identifier in the dashboard.

---

## Step 5 — (Optional) Provide a default for the org config

Without intervention, every event defaults to:
- Active: `true` (the event is dispatched)
- Audience roles: `[]` (no role filter — all admins who pass Cerbos)
- In-app lock: `null` (users can opt in/out themselves)

Super admins can override these at `/settings/notifications/org`. If you want a different default for your event — for example, restrict to `["Procurement Manager"]` — set it in the seed step or via the admin UI after the event first appears.

---

## What you do NOT need to do

- **No code changes to the settings UI.** Both `/settings/notifications` (per-user) and `/settings/notifications/org` (super-admin) iterate over `EVENT_PERMISSION_MAP` at runtime. Add the entry in Step 2 and the rows appear automatically on next page load.
- **No DB migration for the event.** Preference rows are created lazily when a user toggles a channel. Missing rows fall through to the org default.
- **No Cerbos policy changes** (assuming your module already has a policy covering the `kind` you put in `cerbosResource`). The notification system reuses your module's existing `<kind>:read` rule — no `notification:read` shadow policy.
- **No subscriber file** if `source: "audit"` — the audit dispatcher handles it from the audit log row.

---

## Quick checklist

```
☐ Service emits event with eventBus.emit({ name: "<module>.<entity>.<verb>", data: { id, ... } })
☐ Entry added to EVENT_PERMISSION_MAP with the right Cerbos resource + action + domain
☐ Subscriber created at src/subscribers/notify-<event-name>.ts
    ☐ Returns early if entry.source !== "event-bus"
    ☐ Re-fetches the entity (don't trust stale event data)
    ☐ Resolves actor via resolveActor()
    ☐ Calls notify() with actorUserId for self-exclusion
    ☐ deepLink uses /<plural-entity>/<id>, NOT /admin/...
☐ Novu workflow created in dashboard with identifier = workflowIdFor(eventId)
    ☐ In-app step has Subject/Body/Redirect URL bound to payload fields
☐ Tested end-to-end:
    ☐ Logs show pipeline reducing candidates as expected
    ☐ Actor doesn't get notified about their own action
    ☐ Users who lack <kind>:read don't get notified
    ☐ Settings UI shows the new event in the matrix
```

---

## Where things live

Since the Epic E cutover the stack spans two repos. The rule of thumb: **cortex-core owns how notifications work; cortex-base owns what this app notifies about.**

### cortex-base (this repo) — the app-specific half

| Concern | File |
|---------|------|
| Event registry (single source of truth) | `src/loaders/notifications.ts` (`registerEventPermissions`) |
| Bridge registration at boot | `src/loaders/notifications.ts` (`registerNotificationBridge`) |
| Subscribers (domain triggers) | `src/subscribers/notify-*.ts`, `src/subscribers/mimir-frd-*.ts` |
| Audit-driven dispatcher | `src/subscribers/notify-from-audit.ts` |
| Cerbos policies | `src/policies/notification-*.ts`, `src/modules/notification-{config,preferences}/policy/` |
| Module + plugin registration | `medusa-config.ts` (`notificationModules()` spread + `plugins:[]`) |
| Env (`NOVU_*`, `NOTIFICATIONS_ENABLED`) | `src/lib/env.ts` |
| Seed / maintenance scripts | `src/scripts/{seed,smoke-test,expand-event-channels,cleanup-orphan}-*.ts` |

### cortex-core — the reusable half

| Concern | Package / file |
|---------|----------------|
| Dispatch pipeline (`notify()`) | `@medusajs/notifications` → `lib/notify.ts` |
| Cerbos filter | `@medusajs/notifications` → `lib/cerbos-filter.ts` |
| Helper utilities (`getAllAdminUserIds`, `resolveActor`) | `@medusajs/notifications` → `lib/notification-helpers.ts` |
| Permission-registry seam | `@medusajs/notifications` → `lib/permission-registry.ts` |
| Novu Bridge + health route | `@medusajs/notifications` → `api/notification-bridge/` |
| Preferences / events / sections API | `@medusajs/notifications` → `api/admin/notification-*/` |
| Notifications settings UI | `@medusajs/notifications` → `admin/routes/settings/notifications/` |
| Event / section / prefs data models | `@medusajs/notification-registry` |
| Per-user read / archived / snoozed state | `@medusajs/notification-user-state` |
| Saved inbox views | `@medusajs/notification-saved-view` |
| Novu transport (the provider itself) | `@medusajs/notification-novu` |
| Workflow id convention | `workflowIdFor()` in `@medusajs/notification-registry` |
| Dashboard inbox + bell | `cortex-core/packages/admin/dashboard/src/routes/notifications/notifications.tsx` |

> **Note on the state / saved-view routes.** `src/api/admin/notification-state/*`
> and `src/api/admin/notification-saved-views/*` are thin shims in this repo that
> forward to the cortex-core module services. They exist only because Medusa
> doesn't auto-discover admin routes from *module* packages. They are slated to
> move into the `@medusajs/notifications` plugin, which does auto-register routes.

---

## Worked example — Purchase Order cancellation

Every layer of the pipeline is exercised by the PO module. Open the files below side-by-side when wiring up a new module.

| Layer | PO cancellation reference |
|---|---|
| Event id constant | `POM_EVENTS.PO_CANCELLED = "pom.purchase_order.cancelled"` in [src/modules/pom/types.ts](../src/modules/pom/types.ts) |
| Emit | Workflow step `emitCancelledEventStep` in [src/workflows/pom/cancel-po.ts](../src/workflows/pom/cancel-po.ts) |
| Registry entry | "pom.purchase_order.cancelled" entry in [src/loaders/notifications.ts](../src/loaders/notifications.ts) |
| Subscriber | [src/subscribers/notify-purchase-order-cancelled.ts](../src/subscribers/notify-purchase-order-cancelled.ts) |
| Cerbos gate (reused, not new) | PO policy at [src/modules/pom/policy/index.ts](../src/modules/pom/policy/index.ts) — its `purchase_order:read` rule |
| Novu workflow | Identifier `pom-purchase-order-cancelled` in the Novu dashboard at http://localhost:4000 |
| Settings UI row | Auto from registry — visible at `/settings/notifications` and `/settings/notifications/org` |

**Two PO-specific gotchas worth noting:**

1. **Actor stored differently on create vs cancel.** Creation has a top-level `created_by` column on the model; the subscriber reads `po.created_by`. Cancellation stores `cancelled_by` inside `metadata` (no column on the model); the subscriber reads `po.metadata.cancelled_by`. Always treat the entity as the authoritative source for the actor — the event payload is fallback only.
2. **Use the human reference, not the ULID.** Title is `"<Actor> cancelled purchase order PO-2026-0008"`, where `PO-2026-0008` is `po.po_number`. The internal id goes only in `deepLink`. Every entity in this codebase has a human reference field — use it.

**Shortest path to a new module's notification:** copy [notify-purchase-order-cancelled.ts](../src/subscribers/notify-purchase-order-cancelled.ts), swap the event constant + entity service + payload fields, then add the registry entry and the Novu workflow.

---

## Troubleshooting

**No notifications arriving at all.**
1. Is `NOTIFICATIONS_ENABLED=true` in `.env`?
2. Is the Novu API reachable? Check `NOVU_API_URL`, `NOVU_SECRET_KEY`, `NOVU_APP_ID` in `.env`.
3. Is the Novu workflow Active in the dashboard?
4. Does the workflow identifier match exactly (kebab-case)?

**Pipeline drops all candidates.**
- Check the log line `pipeline: candidates=N → afterActor=X → afterCerbos=Y → ...`. The stage where the count goes to 0 is your culprit.
- `afterCerbos=0`: nobody can read the entity. Check that recipients' roles include `<kind>:read` on the resource. Test in the Cerbos audit log.
- `afterOrgConfig=0`: the event is marked inactive or the audience-roles filter excludes everyone. Check `/settings/notifications/org`.

**Actor still receives their own notification.**
- The route handler is passing `"system"` as the actor. Check that `(req as any).auth_context?.actor_id` is being used, not `req.user?.id` (which is always undefined in Medusa v2).
- The actor field is stored in the entity but the subscriber isn't reading it. Add it to the `select` list in the `retrieve…` call.

**Title shows the wrong name** (e.g. "New User" instead of the real person).
- The user's `first_name` / `last_name` in the Medusa users table are placeholder values. Have them fill in their profile, or have `resolveActor` prefer email if the stored name matches known placeholders.

**Event doesn't appear in `/settings/notifications`.**
- Missing from `EVENT_PERMISSION_MAP`. The UI builds the list by iterating that map.
- Hard-refresh the dashboard — Vite caches the bundle aggressively.
