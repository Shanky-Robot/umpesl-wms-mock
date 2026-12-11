import { sanitizeBody } from "../audit-sanitizer"

describe("sanitizeBody", () => {
  it("returns null for null/undefined input", () => {
    expect(sanitizeBody(null)).toBeNull()
    expect(sanitizeBody(undefined)).toBeNull()
  })

  it("passes through non-sensitive fields unchanged", () => {
    const body = { name: "Acme Corp", status: "active", amount: 5000 }
    expect(sanitizeBody(body)).toEqual(body)
  })

  it("redacts password fields", () => {
    const body = { email: "user@test.com", password: "s3cret!", password_confirmation: "s3cret!" }
    const result = sanitizeBody(body)
    expect(result).toEqual({
      email: "user@test.com",
      password: "[REDACTED]",
      password_confirmation: "[REDACTED]",
    })
  })

  it("redacts token and api_key fields", () => {
    const body = { token: "abc123", api_key: "key_xxx", refresh_token: "ref_yyy", name: "ok" }
    const result = sanitizeBody(body)
    expect(result).toEqual({
      token: "[REDACTED]",
      api_key: "[REDACTED]",
      refresh_token: "[REDACTED]",
      name: "ok",
    })
  })

  it("redacts nested sensitive fields", () => {
    const body = {
      user: { name: "Alice", secret: "hidden" },
      data: { value: 1 },
    }
    const result = sanitizeBody(body)
    expect(result).toEqual({
      user: { name: "Alice", secret: "[REDACTED]" },
      data: { value: 1 },
    })
  })

  it("redacts sensitive fields inside arrays", () => {
    const body = {
      items: [
        { id: 1, api_secret: "xxx" },
        { id: 2, api_secret: "yyy" },
      ],
    }
    const result = sanitizeBody(body)
    expect(result).toEqual({
      items: [
        { id: 1, api_secret: "[REDACTED]" },
        { id: 2, api_secret: "[REDACTED]" },
      ],
    })
  })

  it("handles suffixed variants like auth_token, user_password", () => {
    const body = { auth_token: "tok", user_password: "pw", jwt: "j.w.t" }
    const result = sanitizeBody(body)
    expect(result).toEqual({
      auth_token: "[REDACTED]",
      user_password: "[REDACTED]",
      jwt: "[REDACTED]",
    })
  })

  it("is case-insensitive for key matching", () => {
    const body = { PASSWORD: "x", Token: "y", API_KEY: "z" }
    const result = sanitizeBody(body)
    expect(result).toEqual({
      PASSWORD: "[REDACTED]",
      Token: "[REDACTED]",
      API_KEY: "[REDACTED]",
    })
  })

  it("does not mutate the original object", () => {
    const body = { password: "secret", name: "test" }
    sanitizeBody(body)
    expect(body.password).toBe("secret")
  })
})
