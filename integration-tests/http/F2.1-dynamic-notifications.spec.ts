/**
 * Integration tests for F2.1 — Dynamic (DB-Driven) Notification System.
 *
 * Tests the full HTTP flow against a running Medusa instance with a real
 * PostgreSQL database, real Cerbos, and a mocked Novu trigger surface
 * (we intercept Novu calls but exercise the rest of the pipeline end-to-end).
 *
 * Per spec §14.3. These tests are TDD-first — they assume the package and
 * routes exist but are not yet implemented.
 */

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import type { IEventBusModuleService } from "@medusajs/framework/types"

const SUPER_ADMIN_AUTH = "Bearer test-super-admin-token"
const REGULAR_ADMIN_AUTH = "Bearer test-regular-admin-token"
const NOVU_BRIDGE_SECRET = "test-bridge-secret"

// ──────────────────────────────────────────────────────────────────────────

medusaIntegrationTestRunner({
  env: {
    NOVU_BRIDGE_SECRET,
    NOTIFICATIONS_ENABLED: "true",
  },
  testSuite: ({ api, getContainer }) => {
    let container: MedusaContainer
    let novuTriggerSpy: jest.Mock
    let mailtrapInbox: { subject: string; to: string; body: string }[]

    beforeAll(async () => {
      container = getContainer()
    })

    beforeEach(async () => {
      // Reset Novu trigger spy and email inbox between tests
      novuTriggerSpy = jest.fn().mockResolvedValue({ data: { ok: true } })
      mailtrapInbox = []
      container.resolve<{ triggerWorkflowBulk: unknown }>("novuClient").triggerWorkflowBulk =
        novuTriggerSpy

      // Run the registry seed so the 6 seeded events exist
      await runSeed(container)
    })

    afterEach(async () => {
      await truncateNotificationTables(container)
    })

    // ────────────────────────────────────────────────────────────────────
    // SECTION CRUD
    // ────────────────────────────────────────────────────────────────────

    describe("POST /admin/notification-sections", () => {
      it("creates a new section with valid input (super_admin)", async () => {
        const res = await api.post(
          "/admin/notification-sections",
          { key: "team", label: "Team", description: "Internal team events", display_order: 5 },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        expect(res.status).toBe(200)
        expect(res.data.section).toMatchObject({
          key: "team",
          label: "Team",
          description: "Internal team events",
          display_order: 5,
          is_archived: false,
        })
      })

      it("rejects regular admin without super_admin role (403)", async () => {
        const res = await api
          .post(
            "/admin/notification-sections",
            { key: "team", label: "Team" },
            { headers: { authorization: REGULAR_ADMIN_AUTH } }
          )
          .catch((e) => e.response)

        expect(res.status).toBe(403)
      })

      it("returns 409 NOTIFICATION_SECTION_KEY_TAKEN on duplicate key", async () => {
        await api.post(
          "/admin/notification-sections",
          { key: "team", label: "Team" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const res = await api
          .post(
            "/admin/notification-sections",
            { key: "team", label: "Team Two" },
            { headers: { authorization: SUPER_ADMIN_AUTH } }
          )
          .catch((e) => e.response)

        expect(res.status).toBe(409)
        expect(res.data.code).toBe("NOTIFICATION_SECTION_KEY_TAKEN")
      })

      it("rejects invalid key format (400 VALIDATION_ERROR)", async () => {
        const res = await api
          .post(
            "/admin/notification-sections",
            { key: "Team!", label: "Team" },
            { headers: { authorization: SUPER_ADMIN_AUTH } }
          )
          .catch((e) => e.response)

        expect(res.status).toBe(400)
        expect(res.data.code).toBe("VALIDATION_ERROR")
      })
    })

    describe("PATCH /admin/notification-sections/:id", () => {
      it("updates label and display_order", async () => {
        const created = await api.post(
          "/admin/notification-sections",
          { key: "team", label: "Team" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const res = await api.patch(
          `/admin/notification-sections/${created.data.section.id}`,
          { label: "My Team", display_order: 10 },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        expect(res.data.section.label).toBe("My Team")
        expect(res.data.section.display_order).toBe(10)
      })

      it("does not allow changing the section key", async () => {
        const created = await api.post(
          "/admin/notification-sections",
          { key: "team", label: "Team" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const res = await api.patch(
          `/admin/notification-sections/${created.data.section.id}`,
          // `key` is immutable; the route must ignore it (asserted below).
          { key: "new-key", label: "Team" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        expect(res.data.section.key).toBe("team")
      })
    })

    describe("DELETE /admin/notification-sections/:id", () => {
      it("cascades active events into a system Uncategorized section", async () => {
        const sec = await api.post(
          "/admin/notification-sections",
          { key: "doomed", label: "Doomed" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        const evt = await api.post(
          "/admin/notification-events",
          {
            event_key: "doomed.event",
            label: "Doomed event",
            section_id: sec.data.section.id,
            source: "event-bus",
            cerbos_resource_kind: "order",
          },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        await api.delete(`/admin/notification-sections/${sec.data.section.id}`, {
          headers: { authorization: SUPER_ADMIN_AUTH },
        })

        const eventAfter = await api.get(`/admin/notification-events/${evt.data.event.id}`, {
          headers: { authorization: SUPER_ADMIN_AUTH },
        })

        expect(eventAfter.data.event.deleted_at).toBeNull()
        const newSection = await api.get(
          `/admin/notification-sections/${eventAfter.data.event.section_id}`,
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        expect(newSection.data.section.key).toBe("uncategorized")
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // EVENT CRUD
    // ────────────────────────────────────────────────────────────────────

    describe("POST /admin/notification-events", () => {
      it("creates a new event with valid input", async () => {
        const sec = await api.post(
          "/admin/notification-sections",
          { key: "orders-test", label: "Orders Test" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const res = await api.post(
          "/admin/notification-events",
          {
            event_key: "order.updated",
            label: "Order updated",
            section_id: sec.data.section.id,
            source: "audit",
            entity_type: "order",
            http_verb: "PATCH",
            cerbos_resource_kind: "order",
            cerbos_resource_action: "read",
            default_channels: ["in_app", "email"],
          },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        expect(res.status).toBe(200)
        expect(res.data.event).toMatchObject({
          event_key: "order.updated",
          source: "audit",
          entity_type: "order",
          http_verb: "PATCH",
          is_seeded: false,
          is_active: true,
        })
      })

      it("returns 409 NOTIFICATION_EVENT_KEY_TAKEN on duplicate event_key", async () => {
        const sec = await api.post(
          "/admin/notification-sections",
          { key: "test-section", label: "Test" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const res = await api
          .post(
            "/admin/notification-events",
            {
              event_key: "order.placed", // seeded already
              label: "Dup",
              section_id: sec.data.section.id,
              source: "event-bus",
              cerbos_resource_kind: "order",
            },
            { headers: { authorization: SUPER_ADMIN_AUTH } }
          )
          .catch((e) => e.response)

        expect(res.status).toBe(409)
        expect(res.data.code).toBe("NOTIFICATION_EVENT_KEY_TAKEN")
      })

      it("rejects source=audit without entity_type (400)", async () => {
        const sec = await api.post(
          "/admin/notification-sections",
          { key: "test", label: "Test" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const res = await api
          .post(
            "/admin/notification-events",
            {
              event_key: "order.updated",
              label: "Order updated",
              section_id: sec.data.section.id,
              source: "audit",
              http_verb: "PATCH",
              cerbos_resource_kind: "order",
            },
            { headers: { authorization: SUPER_ADMIN_AUTH } }
          )
          .catch((e) => e.response)

        expect(res.status).toBe(400)
        expect(res.data.code).toBe("VALIDATION_ERROR")
      })

      it("rejects assignment to an archived section", async () => {
        const sec = await api.post(
          "/admin/notification-sections",
          { key: "arch", label: "Arch" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        await api.patch(
          `/admin/notification-sections/${sec.data.section.id}`,
          { is_archived: true },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const res = await api
          .post(
            "/admin/notification-events",
            {
              event_key: "order.updated",
              label: "Order updated",
              section_id: sec.data.section.id,
              source: "event-bus",
              cerbos_resource_kind: "order",
            },
            { headers: { authorization: SUPER_ADMIN_AUTH } }
          )
          .catch((e) => e.response)

        expect(res.status).toBe(400)
        expect(res.data.code).toBe("NOTIFICATION_SECTION_ARCHIVED")
      })
    })

    describe("DELETE /admin/notification-events/:id", () => {
      it("returns 409 NOTIFICATION_EVENT_IS_SEEDED for seeded events", async () => {
        const events = await api.get(
          "/admin/notification-events?event_key=order.placed",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        const seededId = events.data.events[0].id

        const res = await api
          .delete(`/admin/notification-events/${seededId}`, {
            headers: { authorization: SUPER_ADMIN_AUTH },
          })
          .catch((e) => e.response)

        expect(res.status).toBe(409)
        expect(res.data.code).toBe("NOTIFICATION_EVENT_IS_SEEDED")
        expect(res.data.message).toMatch(/deactivate/i)
      })

      it("soft-deletes non-seeded events", async () => {
        const sec = await api.post(
          "/admin/notification-sections",
          { key: "tmp", label: "Tmp" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        const created = await api.post(
          "/admin/notification-events",
          {
            event_key: "test.event",
            label: "Test",
            section_id: sec.data.section.id,
            source: "event-bus",
            cerbos_resource_kind: "order",
          },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const res = await api.delete(
          `/admin/notification-events/${created.data.event.id}`,
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        expect(res.status).toBe(200)
        expect(res.data.deleted).toBe(true)

        const after = await api
          .get(`/admin/notification-events/${created.data.event.id}`, {
            headers: { authorization: SUPER_ADMIN_AUTH },
          })
          .catch((e) => e.response)
        expect(after.status).toBe(404)
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // NOVU BRIDGE ENDPOINT
    // ────────────────────────────────────────────────────────────────────

    describe("POST /notification-bridge", () => {
      it("returns workflow definitions for active events with a valid HMAC", async () => {
        const body = JSON.stringify({ action: "preview" })
        const signature = computeHmac(NOVU_BRIDGE_SECRET, body)

        const res = await api.post("/notification-bridge", JSON.parse(body), {
          headers: {
            "content-type": "application/json",
            "novu-signature": signature,
          },
        })

        expect(res.status).toBe(200)
        const workflowIds = res.data.workflows?.map((w: Record<string, unknown>) => w.id) ?? []
        expect(workflowIds).toEqual(
          expect.arrayContaining([
            "order-placed",
            "order-canceled",
            "pom-purchase-order-created",
            "pom-purchase-order-cancelled",
            "inventory-low-stock",
            "user-mentioned",
          ])
        )
      })

      it("rejects requests without HMAC signature (401)", async () => {
        const res = await api
          .post("/notification-bridge", { action: "preview" }, { headers: {} })
          .catch((e) => e.response)

        expect(res.status).toBe(401)
      })

      it("rejects requests with mismatched HMAC (401)", async () => {
        const res = await api
          .post(
            "/notification-bridge",
            { action: "preview" },
            { headers: { "novu-signature": "wrong" } }
          )
          .catch((e) => e.response)

        expect(res.status).toBe(401)
      })

      it("sets Cache-Control: no-store", async () => {
        const body = JSON.stringify({ action: "preview" })
        const signature = computeHmac(NOVU_BRIDGE_SECRET, body)

        const res = await api.post("/notification-bridge", JSON.parse(body), {
          headers: { "novu-signature": signature },
        })

        expect(res.headers["cache-control"]).toMatch(/no-store/)
      })

      it("includes a newly-created event in the next response", async () => {
        const sec = await api.get(
          "/admin/notification-sections?key=orders",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        await api.post(
          "/admin/notification-events",
          {
            event_key: "order.updated",
            label: "Order updated",
            section_id: sec.data.sections[0].id,
            source: "audit",
            entity_type: "order",
            http_verb: "PATCH",
            cerbos_resource_kind: "order",
          },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const body = JSON.stringify({ action: "preview" })
        const signature = computeHmac(NOVU_BRIDGE_SECRET, body)
        const res = await api.post("/notification-bridge", JSON.parse(body), {
          headers: { "novu-signature": signature },
        })

        const ids = res.data.workflows.map((w: Record<string, unknown>) => w.id)
        expect(ids).toContain("order-updated")
      })
    })

    describe("GET /notification-bridge/health", () => {
      it("returns ok with event count", async () => {
        const res = await api.get("/notification-bridge/health")
        expect(res.status).toBe(200)
        expect(res.data).toMatchObject({ ok: true, event_count: 6 })
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // END-TO-END: AUDIT-DRIVEN FLOW
    // ────────────────────────────────────────────────────────────────────

    describe("End-to-end audit-driven flow", () => {
      it("registering a source=audit event causes future admin mutations to fire it", async () => {
        // 1. Register the new event
        const sec = await api.get("/admin/notification-sections?key=orders", {
          headers: { authorization: SUPER_ADMIN_AUTH },
        })
        await api.post(
          "/admin/notification-events",
          {
            event_key: "order.updated",
            label: "Order updated",
            section_id: sec.data.sections[0].id,
            source: "audit",
            entity_type: "order",
            http_verb: "PATCH",
            cerbos_resource_kind: "order",
            default_channels: ["in_app"],
          },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        // 2. Make an admin PATCH on /admin/orders/:id (assuming a fixture order exists)
        const orderId = await seedTestOrder(container)
        await api.patch(
          `/admin/orders/${orderId}`,
          { metadata: { note: "x" } },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        // 3. Wait for the audit→notify-from-audit subscriber to fire
        await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)

        // 4. Verify the trigger was for "order-updated"
        const call = novuTriggerSpy.mock.calls[0]?.[0]?.[0]
        expect(call.workflowId).toBe("order-updated")
        expect(call.payload._eventId).toBe("order.updated")
      })

      it("audit-driven event does NOT fire for the actor themselves", async () => {
        const sec = await api.get("/admin/notification-sections?key=orders", {
          headers: { authorization: SUPER_ADMIN_AUTH },
        })
        await api.post(
          "/admin/notification-events",
          {
            event_key: "order.updated",
            label: "Order updated",
            section_id: sec.data.sections[0].id,
            source: "audit",
            entity_type: "order",
            http_verb: "PATCH",
            cerbos_resource_kind: "order",
          },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const orderId = await seedTestOrder(container)
        await api.patch(
          `/admin/orders/${orderId}`,
          { metadata: { note: "x" } },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)

        const call = novuTriggerSpy.mock.calls[0]?.[0]?.[0]
        const recipientIds = call.recipients.map((r: Record<string, unknown>) => r.subscriberId)
        const actorId = await getActorIdForToken(SUPER_ADMIN_AUTH, container)
        expect(recipientIds).not.toContain(actorId)
      })

      it("does NOT fire for events whose admin mutation is unrelated", async () => {
        // No event registered for /admin/vendors PATCH
        const vendorId = await seedTestVendor(container)
        await api.patch(
          `/admin/vendors/${vendorId}`,
          { name: "Renamed" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        // Give the subscriber a chance — but it should not fire
        await new Promise((r) => setTimeout(r, 1000))
        expect(novuTriggerSpy).not.toHaveBeenCalled()
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // END-TO-END: EVENT-BUS FLOW
    // ────────────────────────────────────────────────────────────────────

    describe("End-to-end event-bus flow", () => {
      it("emitting a seeded event_key triggers Novu after passing the pipeline", async () => {
        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({
          name: "pom.purchase_order.created",
          data: { id: "po_test_1", created_by: "usr_admin_1" },
        })

        await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)

        const call = novuTriggerSpy.mock.calls[0]?.[0]?.[0]
        expect(call.workflowId).toBe("pom-purchase-order-created")
      })

      it("emitting an unregistered event_key fires no notification (safe default)", async () => {
        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({ name: "ghost.event", data: {} })

        await new Promise((r) => setTimeout(r, 1000))
        expect(novuTriggerSpy).not.toHaveBeenCalled()
      })

      it("emitting an inactive event_key fires no notification", async () => {
        // Deactivate order.placed
        const events = await api.get(
          "/admin/notification-events?event_key=order.placed",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        await api.patch(
          `/admin/notification-events/${events.data.events[0].id}`,
          { is_active: false },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({ name: "order.placed", data: { id: "ord_x" } })

        await new Promise((r) => setTimeout(r, 1000))
        expect(novuTriggerSpy).not.toHaveBeenCalled()
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // SEEDED EVENTS REGRESSION
    // ────────────────────────────────────────────────────────────────────

    describe("Seeded events regression", () => {
      it("all 6 seeded events are present with is_seeded=true after seed", async () => {
        const res = await api.get(
          "/admin/notification-events?include_inactive=true&limit=200",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const seeded = res.data.events.filter((e: Record<string, unknown>) => e.is_seeded)
        const keys = seeded.map((e: Record<string, unknown>) => e.event_key).sort()

        expect(keys).toEqual(
          [
            "inventory.low_stock",
            "order.canceled",
            "order.placed",
            "pom.purchase_order.cancelled",
            "pom.purchase_order.created",
            "user.mentioned",
          ].sort()
        )
      })

      it("each seeded event fires identically to Phase 2 behaviour when emitted", async () => {
        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        const cases = [
          { name: "order.placed", workflow: "order-placed" },
          { name: "order.canceled", workflow: "order-canceled" },
          { name: "inventory.low_stock", workflow: "inventory-low-stock" },
          { name: "user.mentioned", workflow: "user-mentioned" },
          { name: "pom.purchase_order.created", workflow: "pom-purchase-order-created" },
          { name: "pom.purchase_order.cancelled", workflow: "pom-purchase-order-cancelled" },
        ]

        for (const c of cases) {
          novuTriggerSpy.mockClear()
          await eventBus.emit({ name: c.name, data: { id: "x" } })
          await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)
          const call = novuTriggerSpy.mock.calls[0]?.[0]?.[0]
          expect(call.workflowId).toBe(c.workflow)
        }
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // CERBOS PRIVILEGE FILTERING
    // ────────────────────────────────────────────────────────────────────

    describe("Privilege filtering (Cerbos)", () => {
      it("does not deliver a notification to a user without resource:read", async () => {
        // Seed two users: alice has order:read, bob does not
        await seedUserWithRoles(container, "alice", ["order:read"])
        await seedUserWithRoles(container, "bob", [])

        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({ name: "order.placed", data: { id: "ord_1" } })

        await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)
        const recipients = novuTriggerSpy.mock.calls[0]?.[0]?.[0]?.recipients?.map(
          (r: Record<string, unknown>) => r.subscriberId
        )

        expect(recipients).toContain("usr_alice")
        expect(recipients).not.toContain("usr_bob")
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // AUDIENCE ROLE FILTERING
    // ────────────────────────────────────────────────────────────────────

    describe("Audience role filtering", () => {
      it("restricts a notification to users with one of the audience_roles", async () => {
        await seedUserWithRoles(container, "alice", ["order:read"], ["Procurement Manager"])
        await seedUserWithRoles(container, "bob", ["order:read"], ["Viewer"])

        // Configure the event with audience_roles
        const events = await api.get(
          "/admin/notification-events?event_key=order.placed",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        await api.patch(
          `/admin/notification-config/${events.data.events[0].id}`,
          { audience_roles: ["Procurement Manager"] },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({ name: "order.placed", data: { id: "ord_1" } })

        await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)
        const recipients = novuTriggerSpy.mock.calls[0]?.[0]?.[0]?.recipients?.map(
          (r: Record<string, unknown>) => r.subscriberId
        )

        expect(recipients).toContain("usr_alice")
        expect(recipients).not.toContain("usr_bob")
      })

      it("empty audience_roles means no audience filter (all users pass)", async () => {
        await seedUserWithRoles(container, "alice", ["order:read"], ["Procurement Manager"])
        await seedUserWithRoles(container, "bob", ["order:read"], ["Viewer"])

        // No audience set on config (default)
        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({ name: "order.placed", data: { id: "ord_1" } })

        await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)
        const recipients = novuTriggerSpy.mock.calls[0]?.[0]?.[0]?.recipients?.map(
          (r: Record<string, unknown>) => r.subscriberId
        )

        expect(recipients).toEqual(expect.arrayContaining(["usr_alice", "usr_bob"]))
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // CHANNEL LOCKS & USER PREFS
    // ────────────────────────────────────────────────────────────────────

    describe("Channel locks and user preferences", () => {
      it("locked-on email delivers to a user who has opted out of email", async () => {
        await seedUserWithRoles(container, "alice", ["order:read"])
        // Alice opts out of email for order.placed
        await api.patch(
          "/admin/notification-preferences/order.placed",
          { channels: { in_app: true, email: false } },
          { headers: { authorization: "Bearer test-alice-token" } }
        )

        // Org locks email on
        const events = await api.get(
          "/admin/notification-events?event_key=order.placed",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        await api.patch(
          `/admin/notification-config/${events.data.events[0].id}`,
          {
            available_channels: ["in_app", "email"],
            locked_channels: { email: "on" },
          },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({ name: "order.placed", data: { id: "ord_1" } })

        await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)
        const call = novuTriggerSpy.mock.calls[0]?.[0]?.[0]
        expect(call.payload.channels).toEqual(expect.arrayContaining(["in_app", "email"]))
      })

      it("locked-off email never delivers even when user opted in", async () => {
        await seedUserWithRoles(container, "alice", ["order:read"])
        await api.patch(
          "/admin/notification-preferences/order.placed",
          { channels: { in_app: true, email: true } },
          { headers: { authorization: "Bearer test-alice-token" } }
        )

        const events = await api.get(
          "/admin/notification-events?event_key=order.placed",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        await api.patch(
          `/admin/notification-config/${events.data.events[0].id}`,
          {
            available_channels: ["in_app", "email"],
            locked_channels: { email: "off" },
          },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({ name: "order.placed", data: { id: "ord_1" } })

        await waitForCondition(() => novuTriggerSpy.mock.calls.length > 0, 5000)
        const call = novuTriggerSpy.mock.calls[0]?.[0]?.[0]
        expect(call.payload.channels).not.toContain("email")
      })

      it("user prefs PATCH silently drops channels not in org available_channels", async () => {
        await seedUserWithRoles(container, "alice", ["order:read"])

        // Org excludes email
        const events = await api.get(
          "/admin/notification-events?event_key=order.placed",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        await api.patch(
          `/admin/notification-config/${events.data.events[0].id}`,
          { available_channels: ["in_app"] },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        // Alice tries to opt in to email anyway
        const res = await api.patch(
          "/admin/notification-preferences/order.placed",
          { channels: { in_app: true, email: true } },
          { headers: { authorization: "Bearer test-alice-token" } }
        )

        expect(res.status).toBe(200)
        expect(res.data.preference.channels.email).toBeUndefined()
        expect(res.data.preference.channels.in_app).toBe(true)
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // AUDIT LOG CAPTURE
    // ────────────────────────────────────────────────────────────────────

    describe("Audit log capture for registry changes", () => {
      it("records before/after diff when an event is updated", async () => {
        const events = await api.get(
          "/admin/notification-events?event_key=order.placed",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        const id = events.data.events[0].id

        await api.patch(
          `/admin/notification-events/${id}`,
          { label: "Order placed (renamed)" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const auditLog = await api.get(
          `/admin/audit?entity_type=notification_event&entity_id=${id}`,
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const latest = auditLog.data.entries[0]
        expect(latest).toMatchObject({
          entity_type: "notification_event",
          entity_id: id,
          http_method: "PATCH",
        })
        expect(latest.changes).toMatchObject({
          label: { from: "Order placed", to: "Order placed (renamed)" },
        })
      })

      it("records section creation in the audit log", async () => {
        await api.post(
          "/admin/notification-sections",
          { key: "audit-test", label: "Audit test" },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const auditLog = await api.get(
          "/admin/audit?entity_type=notification_section",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        expect(auditLog.data.entries[0]).toMatchObject({
          entity_type: "notification_section",
          http_method: "POST",
        })
      })
    })

    // ────────────────────────────────────────────────────────────────────
    // CACHE BEHAVIOUR
    // ────────────────────────────────────────────────────────────────────

    describe("Registry cache (hot path)", () => {
      it("an event update is observed by the dispatcher within bust window", async () => {
        const events = await api.get(
          "/admin/notification-events?event_key=order.placed",
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )
        await api.patch(
          `/admin/notification-events/${events.data.events[0].id}`,
          { is_active: false },
          { headers: { authorization: SUPER_ADMIN_AUTH } }
        )

        const eventBus = container.resolve<IEventBusModuleService>("event_bus")
        await eventBus.emit({ name: "order.placed", data: { id: "ord_1" } })

        await new Promise((r) => setTimeout(r, 500))
        expect(novuTriggerSpy).not.toHaveBeenCalled()
      })
    })
  },
})

// ──────────────────────────────────────────────────────────────────────────
// Test helpers
// ──────────────────────────────────────────────────────────────────────────

async function runSeed(_container: MedusaContainer): Promise<void> {
  // Implementation: invoke cortex-base/src/scripts/seed-notification-registry.ts
  // against the test DB. Idempotent.
  throw new Error("runSeed helper not implemented")
}

async function truncateNotificationTables(_container: MedusaContainer): Promise<void> {
  // Implementation: TRUNCATE notification_event, notification_section,
  // notification_config, notification_preference between tests so each
  // test starts from a known state. The seed re-runs in beforeEach.
  throw new Error("truncateNotificationTables helper not implemented")
}

async function seedTestOrder(_container: MedusaContainer): Promise<string> {
  // Insert a test order and return its id
  throw new Error("seedTestOrder helper not implemented")
}

async function seedTestVendor(_container: MedusaContainer): Promise<string> {
  throw new Error("seedTestVendor helper not implemented")
}

async function seedUserWithRoles(
  _container: MedusaContainer,
  _userIdSuffix: string,
  _cerbosPermissions: string[],
  _roleNames: string[] = []
): Promise<void> {
  // Insert a user with the given Cerbos permission keys and role names.
  // userId is `usr_${userIdSuffix}`.
  throw new Error("seedUserWithRoles helper not implemented")
}

async function getActorIdForToken(
  _token: string,
  _container: MedusaContainer
): Promise<string> {
  // Maps a test bearer token back to the user id it authenticates.
  throw new Error("getActorIdForToken helper not implemented")
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs: number
): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`waitForCondition: predicate did not become true within ${timeoutMs}ms`)
}

function computeHmac(secret: string, body: string): string {
  const crypto = require("crypto")
  return crypto.createHmac("sha256", secret).update(body).digest("hex")
}
