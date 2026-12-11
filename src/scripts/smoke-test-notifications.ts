/**
 * Smoke test for F2.1 — exercises Points 1, 2, 3, 4 of the demo notes:
 *
 *   1. List sections (DB-driven sections work)
 *   2. Create a brand-new event via service (UI-driven creation)
 *   3. PATCH org config to restrict channels (channel selection)
 *   4. PATCH org config to set audience_roles (audience filtering)
 *   + Emit the event, watch the pipeline log to see who delivered to
 *   + Clean up: delete the test event
 *
 * Run inside the container:
 *
 *   docker compose exec medusa-dev npx medusa exec ./src/scripts/smoke-test-notifications.ts
 *
 * Tail the logs in another terminal to see the pipeline output:
 *
 *   docker logs cortex-base-medusa-dev -f --tail 0 | grep -iE "pipeline|notify-|smoke"
 *
 * Idempotent: re-running creates a fresh test event each time and cleans
 * up at the end. If it dies mid-run, just re-run.
 */

import { ExecArgs } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import type { IEventBusModuleService } from "@medusajs/framework/types"

import type { NotificationRegistryModuleService } from "@cortex/notification-registry"

const REGISTRY = "notificationRegistryModuleService"
// Suffix must start with a letter (per the event_key regex), so prefix the
// timestamp with `t` — keeps it unique across re-runs without violating the
// validation rules.
const TEST_EVENT_KEY = `smoke.test.t${Date.now()}`
const TEST_ENTITY_TYPE = "smoke_test"

export default async function smoke({ container }: ExecArgs): Promise<void> {
  const logger = (container.resolve("logger") as { info: (m: string) => void; warn: (m: string) => void; error: (m: string) => void }) ?? {
    info: console.log,
    warn: console.warn,
    error: console.error,
  }
  const log = (m: string) => logger.info(`[smoke] ${m}`)

  const svc = container.resolve<NotificationRegistryModuleService>(REGISTRY)

  log("════════════════════════════════════════════════════════════════")
  log("F2.1 smoke test — exercising Points 1, 2, 3, 4")
  log("════════════════════════════════════════════════════════════════")

  let createdEventId: string | null = null

  try {
    // ── Point 1: sections exist (DB-driven) ────────────────────────────
    log("")
    log("── Point 1: DB-driven sections ─────────────────────────────────")
    const sections = await svc.listNotificationSections({}, { take: 50, order: { display_order: "ASC" } })
    log(`Found ${sections.length} section(s):`)
    for (const s of sections) {
      log(`  • ${s.key.padEnd(15)} → "${s.label}"  (order=${s.display_order}, archived=${s.is_archived})`)
    }
    if (sections.length < 2) {
      throw new Error(
        `Expected ≥ 2 sections (team, procurement). Seed may not have run — try: pnpm exec medusa exec ./src/scripts/seed-notification-registry.ts`,
      )
    }
    const targetSection =
      sections.find((s: { key: string }) => s.key === "procurement") ?? sections[0]
    if (!targetSection) throw new Error("No section available to attach the smoke test event")
    log(`✓ Sections are reachable. Using section "${targetSection.label}" for the next steps.`)

    // ── Point 2: create a new event via service (no code deploy) ──────
    log("")
    log("── Point 2: UI-driven event creation ───────────────────────────")
    log(`Creating event "${TEST_EVENT_KEY}" linked to ${TEST_ENTITY_TYPE}…`)
    const created = await svc.createNotificationEventWithValidation({
      event_key: TEST_EVENT_KEY,
      label: "Smoke Test Event",
      description: "Created by smoke-test-notifications.ts — safe to delete",
      section_id: targetSection.id,
      default_type: "system",
      cerbos_resource_kind: null,
      cerbos_resource_action: "read",
      source: "event-bus",
      default_channels: ["in_app"],
      is_seeded: false,
    })
    createdEventId = created.id
    log(`✓ Event created: id=${created.id}, event_key="${created.event_key}"`)

    // Verify it's in the registry now
    const lookup = await svc.getEventByKey(TEST_EVENT_KEY)
    if (!lookup) throw new Error("Event was created but getEventByKey can't find it (cache bust failed?)")
    log(`✓ getEventByKey() returns the event after create (cache bust works)`)

    // ── Point 3: channel selection ────────────────────────────────────
    log("")
    log("── Point 3: Channel selection ──────────────────────────────────")
    log("Setting available_channels = ['in_app', 'email']…")
    const cfgWithChannels = await svc.updateEventConfigWithValidation(created.id, {
      available_channels: ["in_app"],
    })
    log(`✓ Config updated. available_channels = ${JSON.stringify(cfgWithChannels.available_channels)}`)
    log(`  locked_channels = ${JSON.stringify(cfgWithChannels.locked_channels)}`)
    log(`  active = ${cfgWithChannels.active}`)

    // ── Point 4: audience roles ───────────────────────────────────────
    log("")
    log("── Point 4: Audience role filtering ────────────────────────────")
    log("Setting audience_roles = ['super_admin'] (only super admins receive)…")
    const cfgWithAudience = await svc.updateEventConfigWithValidation(created.id, {
      audience_roles: ["super_admin"],
    })
    log(`✓ Config updated. audience_roles = ${JSON.stringify(cfgWithAudience.audience_roles)}`)

    // ── Emit + observe pipeline ───────────────────────────────────────
    log("")
    log("── Dispatching the event (watch logs for pipeline output) ──────")
    const eventBus = container.resolve<IEventBusModuleService>(Modules.EVENT_BUS)
    log(`Emitting "${TEST_EVENT_KEY}"…`)
    await eventBus.emit({
      name: TEST_EVENT_KEY,
      data: {
        id: "smoke_test_001",
        title: "Smoke test fired",
        description: "If you see this in the bell, the pipeline is working end-to-end.",
      },
    })
    log(`✓ Event emitted. The notify-from-event-bus subscriber will pick it up.`)
    log(`  Look for a line like:`)
    log(`    [notify] ${TEST_EVENT_KEY} pipeline: candidates=N → afterActor=… → afterCerbos=… → afterOrgConfig=… → delivered=M`)
    log(`  delivered=M tells you M users received it.`)

    // Give the subscriber a beat to run
    await new Promise((r) => setTimeout(r, 1500))
  } catch (err) {
    logger.error(
      `[smoke] FAILED: ${err instanceof Error ? err.message : String(err)}`,
    )
    if (err instanceof Error && err.stack) logger.error(err.stack)
    throw err
  } finally {
    // ── Cleanup ────────────────────────────────────────────────────────
    if (createdEventId) {
      try {
        await svc.deleteNotificationEventWithGuard(createdEventId)
        log(`✓ Cleanup: deleted test event ${createdEventId}`)
      } catch (err) {
        log(
          `⚠ Cleanup failed (event ${createdEventId} may need manual delete): ${
            err instanceof Error ? err.message : String(err)
          }`,
        )
      }
    }
    log("")
    log("════════════════════════════════════════════════════════════════")
    log("Smoke test done. If you saw the pipeline log line above, F2.1")
    log("Points 1–4 are working end-to-end.")
    log("════════════════════════════════════════════════════════════════")
  }
}
