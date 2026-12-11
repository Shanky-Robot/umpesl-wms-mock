/**
 * Unit tests for the B.5 Novu invitation dispatch
 * ({@link ../send-invitation-email}). A fake scope resolves a mocked
 * notification module so the tests assert the dispatch payload (template,
 * channel, accept URL, role context) and the graceful-degradation contract
 * without a real notification provider.
 */
import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

// `send-invitation-email` imports `syncSubscriber` from @medusajs/notifications,
// a `file:.yalc` plugin whose build ships as ESM under `.medusa/server`. Left
// unmocked, jest's `--experimental-vm-modules` loader fails to link it and
// CRASHES THE WHOLE RUN with ERR_VM_MODULE_LINK_FAILURE — not just this file,
// so every suite scheduled after it silently never executes. Mocking the
// boundary is correct for a unit test regardless: the Novu subscriber sync is
// an external side effect, not behaviour under test here.
const mockSyncSubscriber = jest.fn()
jest.mock("@cortex/notifications", () => ({
  syncSubscriber: (...args: unknown[]) => mockSyncSubscriber(...args),
}))

// The SMTP fallback (MailHog in dev) — a side effect, mocked at its boundary.
const mockSendInvitation = jest.fn()
jest.mock("../../../services/email-factory", () => ({
  emailService: { sendInvitation: (...args: unknown[]) => mockSendInvitation(...args) },
}))

import {
  INVITATION_CHANNEL,
  ORG_INVITATION_TEMPLATE,
  sendInvitationNotification,
} from "../send-invitation-email"

function makeScope(notification: unknown): MedusaContainer {
  return {
    resolve: (key: string) =>
      key === Modules.NOTIFICATION ? notification : undefined,
  } as unknown as MedusaContainer
}

const baseParams = {
  email: "invitee@example.com",
  inviteToken: "tok_abc",
  invitedByName: "Jane Admin",
  roles: ["Buyer", "Approver"],
  department: "Procurement",
  reportingManager: "mgr_1",
  expiresAt: new Date("2026-07-10T00:00:00.000Z"),
}

describe("sendInvitationNotification", () => {
  const OLD_ENV = process.env

  beforeEach(() => {
    process.env = {
      ...OLD_ENV,
      ADMIN_URL: "https://mo.example.com/app",
      NOTIFICATIONS_ENABLED: "true",
    }
    mockSendInvitation.mockReset().mockResolvedValue({ success: true })
  })
  afterAll(() => {
    process.env = OLD_ENV
  })

  it("dispatches the org-invitation template with accept URL + role context", async () => {
    const createNotifications = jest.fn().mockResolvedValue(undefined)
    const result = await sendInvitationNotification(
      makeScope({ createNotifications }),
      baseParams
    )

    expect(result).toEqual({ success: true })
    expect(createNotifications).toHaveBeenCalledTimes(1)
    const item = createNotifications.mock.calls[0][0]
    expect(item.to).toBe("invitee@example.com")
    expect(item.channel).toBe(INVITATION_CHANNEL)
    expect(item.template).toBe(ORG_INVITATION_TEMPLATE)
    expect(item.data.url).toBe(
      "https://mo.example.com/app/accept-invite?token=tok_abc"
    )
    expect(item.data.role).toBe("Buyer, Approver")
    expect(item.data.roles).toEqual(["Buyer", "Approver"])
    expect(item.data.inviterName).toBe("Jane Admin")
    expect(item.data.department).toBe("Procurement")
    expect(item.data.expiresAt).toBe("2026-07-10T00:00:00.000Z")
  })

  it("sends over SMTP, with the same accept link, when the notification module is absent", async () => {
    const result = await sendInvitationNotification(makeScope(undefined), baseParams)
    expect(result).toEqual({ success: true })
    expect(mockSendInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "invitee@example.com",
        inviteUrl: "https://mo.example.com/app/accept-invite?token=tok_abc",
        roles: ["Buyer", "Approver"],
      })
    )
  })

  it("sends over SMTP when notifications are switched off, without touching Novu", async () => {
    process.env.NOTIFICATIONS_ENABLED = "false"
    const createNotifications = jest.fn()
    const result = await sendInvitationNotification(
      makeScope({ createNotifications }),
      baseParams
    )
    expect(result).toEqual({ success: true })
    expect(createNotifications).not.toHaveBeenCalled()
    expect(mockSendInvitation).toHaveBeenCalledTimes(1)
  })

  it("falls back to SMTP when Novu throws, and reports both if both fail", async () => {
    const createNotifications = jest
      .fn()
      .mockRejectedValue(new Error("novu unreachable"))
    const scope = makeScope({ createNotifications })

    expect(await sendInvitationNotification(scope, baseParams)).toEqual({ success: true })

    mockSendInvitation.mockResolvedValue({ success: false, error: "smtp down" })
    expect(await sendInvitationNotification(scope, baseParams)).toEqual({
      success: false,
      error: "Novu: novu unreachable; SMTP: smtp down",
    })
  })

  it("falls back to the app name for organizationName when none is given", async () => {
    process.env.EMAIL_FROM_NAME = "Acme Corp"
    const createNotifications = jest.fn().mockResolvedValue(undefined)
    await sendInvitationNotification(makeScope({ createNotifications }), baseParams)
    expect(createNotifications.mock.calls[0][0].data.organizationName).toBe(
      "Acme Corp"
    )
  })
})
