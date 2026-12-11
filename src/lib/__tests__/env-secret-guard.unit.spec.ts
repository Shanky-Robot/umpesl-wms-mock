import {
  MIN_SECRET_DISTINCT_CHARS,
  MIN_SECRET_LENGTH,
  evaluateSecretStrength,
  isProtectedEnvironment,
} from "../env-secret-guard"

// A 44-char, high-entropy secret (base64url of 32 random bytes shape).
const STRONG_SECRET = "s7K2pQ9mVx4Zt1Rw8Nc3Ld6Bh0Yj5Fg2Aa9Uu4Ee1Oo"

describe("evaluateSecretStrength (D.6)", () => {
  it("accepts a strong, high-entropy secret", () => {
    expect(STRONG_SECRET.length).toBeGreaterThanOrEqual(MIN_SECRET_LENGTH)
    expect(evaluateSecretStrength(STRONG_SECRET)).toBeNull()
  })

  it("accepts a 32-char hex secret (limited alphabet but enough distinct chars)", () => {
    const hex = "9f86d081884c7d659a2feaa0c55ad015" // 32 chars, 13 distinct
    expect(new Set(hex).size).toBeGreaterThanOrEqual(MIN_SECRET_DISTINCT_CHARS)
    expect(evaluateSecretStrength(hex)).toBeNull()
  })

  it("rejects the built-in default 'supersecret'", () => {
    expect(evaluateSecretStrength("supersecret")).toMatch(/weak\/default/)
  })

  it("rejects known-weak values case-insensitively", () => {
    expect(evaluateSecretStrength("ChangeMe")).toMatch(/weak\/default/)
    expect(evaluateSecretStrength("PASSWORD")).toMatch(/weak\/default/)
  })

  it("rejects a secret shorter than the minimum length", () => {
    expect(evaluateSecretStrength("short-but-varied-Ab12")).toMatch(
      new RegExp(`at least ${MIN_SECRET_LENGTH} characters`)
    )
  })

  it("rejects a long but low-entropy (repetitive) secret", () => {
    const repetitive = "ababababababababababababababababababab" // 38 chars, 2 distinct
    expect(repetitive.length).toBeGreaterThanOrEqual(MIN_SECRET_LENGTH)
    expect(evaluateSecretStrength(repetitive)).toMatch(/low-entropy/)
  })
})

describe("isProtectedEnvironment (D.6)", () => {
  it("is protected when NODE_ENV=production", () => {
    expect(isProtectedEnvironment("production", undefined)).toBe(true)
  })

  it("is protected when APP_ENV=production even if NODE_ENV is unset/development (the D.1 gap)", () => {
    expect(isProtectedEnvironment("development", "production")).toBe(true)
    expect(isProtectedEnvironment(undefined, "production")).toBe(true)
  })

  it("is protected when APP_ENV=staging even if NODE_ENV=development (the D.1 gap)", () => {
    expect(isProtectedEnvironment("development", "staging")).toBe(true)
  })

  it("is NOT protected in plain development", () => {
    expect(isProtectedEnvironment("development", "development")).toBe(false)
    expect(isProtectedEnvironment(undefined, undefined)).toBe(false)
    expect(isProtectedEnvironment("test", "development")).toBe(false)
  })
})
