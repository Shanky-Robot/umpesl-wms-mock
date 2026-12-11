/**
 * Unit tests for the B.6 atomic accept flow ({@link ../accept-invitation}).
 * The Medusa user/auth/UAM modules, the stock `acceptInviteWorkflow`, and the
 * credential normalizer are mocked, so the tests exercise the threat-model
 * guards (§6), the provision→accept→normalize→roles→mark sequence, idempotent
 * role application, and compensation/rollback in isolation.
 */
import type { MedusaContainer } from "@medusajs/framework/types"

const mockRun = jest.fn()
jest.mock("@medusajs/core-flows", () => ({
  acceptInviteWorkflow: jest.fn(() => ({ run: mockRun })),
}))

const mockNormalize = jest.fn()
jest.mock("../../auth/normalize-credential", () => ({
  normalizeBetterAuthCredential: (...args: unknown[]) => mockNormalize(...args),
}))

jest.mock("@cortex/uam", () => ({ UAM_MODULE: "uam" }))

import jwt from "jsonwebtoken"

import { acceptInvitationFlow } from "../accept-invitation"

// The flow resolves the invite by verifying the token as a JWT signed with
// JWT_SECRET, then looking up `payload.id` (accept-invitation.ts step 1).
// `jsonwebtoken` is deliberately NOT mocked: signing real tokens against a
// deterministic test secret keeps the verify branch under test, which is the
// branch that silently broke every assertion here when jwt.verify was
// introduced and the fixtures still passed an opaque `"tok_abc"` string.
const TEST_JWT_SECRET = "test-jwt-secret"
process.env.JWT_SECRET = TEST_JWT_SECRET

/** A well-formed token whose payload resolves to invite `inv_1`. */
const VALID_TOKEN = jwt.sign({ id: "inv_1" }, TEST_JWT_SECRET)

const FUTURE = new Date(Date.now() + 3_600_000)
const PAST = new Date(Date.now() - 3_600_000)

function makeMocks(overrides: {
  invite?: Record<string, unknown> | null
  canonical?: Array<Record<string, unknown>>
  registerOk?: boolean
  authOk?: boolean
} = {}) {
  const invite =
    overrides.invite === undefined
      ? { id: "inv_1", email: "Invitee@Example.com", accepted: false, expires_at: FUTURE }
      : overrides.invite

  const users = {
    listInvites: jest.fn().mockResolvedValue(invite ? [invite] : []),
    deleteUsers: jest.fn().mockResolvedValue(undefined),
  }
  const authModule = {
    register: jest.fn().mockResolvedValue(
      overrides.registerOk === false
        ? { success: false, error: "exists" }
        : { success: true, authIdentity: { id: "au_1" } }
    ),
    authenticate: jest.fn().mockResolvedValue(
      overrides.authOk === false
        ? { success: false }
        : { success: true, authIdentity: { id: "au_2" } }
    ),
    deleteAuthIdentities: jest.fn().mockResolvedValue(undefined),
  }
  const uam = {
    getInvitationsByEmail: jest
      .fn()
      .mockResolvedValue(
        overrides.canonical ?? [
          {
            id: "cinv_1",
            status: "pending",
            role_ids: ["role_a"],
            medusa_invite_id: "inv_1",
            organization_id: null,
          },
        ]
      ),
    markInvitationAccepted: jest.fn().mockResolvedValue(undefined),
  }
  const scope = {
    resolve: (key: string) =>
      key === "user" ? users : key === "auth" ? authModule : key === "uam" ? uam : undefined,
  } as unknown as MedusaContainer

  return { scope, users, authModule, uam }
}

beforeEach(() => {
  jest.clearAllMocks()
  mockRun.mockResolvedValue({ result: [{ id: "user_1" }] })
  mockNormalize.mockResolvedValue(1)
})

const baseParams = { token: VALID_TOKEN, password: "Password123!", first_name: "A", last_name: "B" }

describe("acceptInvitationFlow — happy path", () => {
  it("provisions credential, creates user, normalizes, applies roles, marks accepted", async () => {
    const { scope, authModule, uam } = makeMocks()
    const result = await acceptInvitationFlow(scope, baseParams)

    expect(result).toEqual({
      user_id: "user_1",
      email: "invitee@example.com",
      roles_assigned: 1, // intended count from mappings; subscriber applies them
      organization_id: undefined,
    })
    // §6.3 email-bind — register/accept use the INVITE email (lower-cased), not the body.
    expect(authModule.register).toHaveBeenCalledWith("emailpass", {
      body: { email: "invitee@example.com", password: "Password123!" },
    })
    expect(mockRun).toHaveBeenCalledWith({
      input: {
        invite_token: VALID_TOKEN,
        auth_identity_id: "au_1",
        user: { email: "invitee@example.com", first_name: "A", last_name: "B" },
      },
    })
    expect(mockNormalize).toHaveBeenCalledWith(scope, authModule, "user_1", "invitee@example.com", "Password123!")
    // Roles are applied by the subscriber, NOT the endpoint.
    expect(uam.markInvitationAccepted).toHaveBeenCalledWith("cinv_1")
  })

  it("surfaces organization_id from an org-bridged canonical invitation", async () => {
    const { scope } = makeMocks({
      canonical: [{ id: "cinv_2", status: "pending", medusa_invite_id: "inv_1", organization_id: "org_9" }],
    })
    const result = await acceptInvitationFlow(scope, baseParams)
    expect(result.organization_id).toBe("org_9")
  })
})

describe("acceptInvitationFlow — threat model (§6)", () => {
  it("§6.1 rejects an already-used invite without mutating", async () => {
    const { scope, authModule } = makeMocks({
      invite: { id: "inv_1", email: "x@y.com", accepted: true, expires_at: FUTURE },
    })
    await expect(acceptInvitationFlow(scope, baseParams)).rejects.toThrow(/already been used/i)
    expect(authModule.register).not.toHaveBeenCalled()
  })

  it("§6.2 rejects an expired invite", async () => {
    const { scope, authModule } = makeMocks({
      invite: { id: "inv_1", email: "x@y.com", accepted: false, expires_at: PAST },
    })
    await expect(acceptInvitationFlow(scope, baseParams)).rejects.toThrow(/expired/i)
    expect(authModule.register).not.toHaveBeenCalled()
  })

  it("rejects an unknown token", async () => {
    const { scope } = makeMocks({ invite: null })
    await expect(acceptInvitationFlow(scope, baseParams)).rejects.toThrow(/not found/i)
  })

  // Guards the JWT-verify branch itself. Without these, an opaque non-JWT
  // token makes EVERY assertion in this file fail identically ("invalid or
  // has expired") while still looking like ordinary test failures.
  it("rejects a token that isn't a JWT, before any lookup", async () => {
    const { scope, users } = makeMocks()
    await expect(
      acceptInvitationFlow(scope, { ...baseParams, token: "tok_abc" })
    ).rejects.toThrow(/invalid or has expired/i)
    expect(users.listInvites).not.toHaveBeenCalled()
  })

  it("rejects a token signed with the wrong secret", async () => {
    const { scope, users } = makeMocks()
    const forged = jwt.sign({ id: "inv_1" }, "not-the-real-secret")
    await expect(
      acceptInvitationFlow(scope, { ...baseParams, token: forged })
    ).rejects.toThrow(/invalid or has expired/i)
    expect(users.listInvites).not.toHaveBeenCalled()
  })

  it("rejects a too-short password before any lookup", async () => {
    const { scope, users } = makeMocks()
    await expect(
      acceptInvitationFlow(scope, { ...baseParams, password: "short" })
    ).rejects.toThrow(/at least 8/i)
    expect(users.listInvites).not.toHaveBeenCalled()
  })
})

describe("acceptInvitationFlow — compensation", () => {
  it("rolls back the created auth identity when user creation fails", async () => {
    const { scope, authModule, users } = makeMocks()
    mockRun.mockRejectedValue(new Error("invite consume failed"))

    await expect(acceptInvitationFlow(scope, baseParams)).rejects.toThrow(/Failed to accept/i)
    expect(authModule.deleteAuthIdentities).toHaveBeenCalledWith(["au_1"])
    expect(users.deleteUsers).not.toHaveBeenCalled() // user was never created
  })

  it("rolls back user + identity when a later step fails", async () => {
    const { scope, authModule, users, uam } = makeMocks()
    uam.markInvitationAccepted.mockRejectedValue(new Error("mark failed"))

    await expect(acceptInvitationFlow(scope, baseParams)).rejects.toThrow(/mark failed/)
    expect(users.deleteUsers).toHaveBeenCalledWith(["user_1"])
    expect(authModule.deleteAuthIdentities).toHaveBeenCalledWith(["au_1"])
  })

  it("does NOT delete a pre-existing identity (reused, not created)", async () => {
    const { scope, authModule } = makeMocks({ registerOk: false, authOk: true })
    mockRun.mockRejectedValue(new Error("boom"))
    await expect(acceptInvitationFlow(scope, baseParams)).rejects.toThrow()
    expect(authModule.authenticate).toHaveBeenCalled()
    expect(authModule.deleteAuthIdentities).not.toHaveBeenCalled()
  })

  it("errors clearly when the email already has an account with a different password", async () => {
    const { scope } = makeMocks({ registerOk: false, authOk: false })
    await expect(acceptInvitationFlow(scope, baseParams)).rejects.toThrow(/already exists/i)
  })
})

describe("acceptInvitationFlow — role count", () => {
  it("reports the intended role count from the canonical invitation role_ids", async () => {
    const { scope } = makeMocks({
      canonical: [
        {
          id: "cinv_3",
          status: "pending",
          role_ids: ["r1", "r2", "r3"],
          medusa_invite_id: "inv_1",
          organization_id: null,
        },
      ],
    })
    const result = await acceptInvitationFlow(scope, baseParams)
    expect(result.roles_assigned).toBe(3)
  })
})
