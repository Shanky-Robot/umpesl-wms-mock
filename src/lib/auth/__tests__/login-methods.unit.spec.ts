import {
  isLoginMethod,
  isMethodAllowed,
  normalizeLoginPolicy,
  type LoginMethodPolicy,
} from "../login-methods"

describe("login-methods (018)", () => {
  describe("isLoginMethod", () => {
    it("accepts known methods and rejects everything else", () => {
      expect(isLoginMethod("emailpass")).toBe(true)
      expect(isLoginMethod("google")).toBe(true)
      expect(isLoginMethod("zoho")).toBe(true)
      expect(isLoginMethod("microsoft")).toBe(false)
      expect(isLoginMethod("")).toBe(false)
      expect(isLoginMethod(null)).toBe(false)
      expect(isLoginMethod(42)).toBe(false)
    })
  })

  describe("normalizeLoginPolicy", () => {
    it("returns undefined for empty / no-op input (no restriction)", () => {
      expect(normalizeLoginPolicy(undefined)).toBeUndefined()
      expect(normalizeLoginPolicy(null)).toBeUndefined()
      expect(normalizeLoginPolicy({})).toBeUndefined()
      expect(normalizeLoginPolicy({ allowed: [] })).toBeUndefined()
    })

    it("drops unknown methods and dedupes the allow-list", () => {
      expect(
        normalizeLoginPolicy({
          allowed: ["emailpass", "emailpass", "facebook", "google"],
        })
      ).toEqual({ allowed: ["emailpass", "google"] })
    })

    it("a forced method becomes the sole allowed method", () => {
      expect(
        normalizeLoginPolicy({ allowed: ["emailpass", "google"], forced: "google" })
      ).toEqual({ allowed: ["google"], forced: "google" })
    })

    it("ignores an invalid forced method", () => {
      expect(
        normalizeLoginPolicy({ allowed: ["emailpass"], forced: "myspace" })
      ).toEqual({ allowed: ["emailpass"] })
    })

    it("keeps require2fa only when strictly true", () => {
      expect(normalizeLoginPolicy({ require2fa: true })).toEqual({
        allowed: [],
        require2fa: true,
      })
      // truthy-but-not-true must not enable it
      expect(
        normalizeLoginPolicy({ require2fa: "yes" as unknown as boolean })
      ).toBeUndefined()
    })
  })

  describe("isMethodAllowed", () => {
    it("permits everything when there is no policy", () => {
      expect(isMethodAllowed(undefined, "emailpass")).toBe(true)
      expect(isMethodAllowed(null, "google")).toBe(true)
      expect(isMethodAllowed({ allowed: [] }, "passkey")).toBe(true)
    })

    it("enforces the allow-list", () => {
      const policy: LoginMethodPolicy = { allowed: ["emailpass", "google"] }
      expect(isMethodAllowed(policy, "emailpass")).toBe(true)
      expect(isMethodAllowed(policy, "google")).toBe(true)
      expect(isMethodAllowed(policy, "github")).toBe(false)
      expect(isMethodAllowed(policy, "magic-link")).toBe(false)
    })

    it("a forced method rejects every other method, even if listed", () => {
      const policy: LoginMethodPolicy = { allowed: ["google"], forced: "google" }
      expect(isMethodAllowed(policy, "google")).toBe(true)
      expect(isMethodAllowed(policy, "emailpass")).toBe(false)
    })
  })
})
