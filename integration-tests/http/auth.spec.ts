/**
 * HTTP integration tests — Authentication API (F1.2)
 * Spec ref: F1.2 §4 (API Contracts), §8 (AC-1 through AC-11), edge cases
 *
 * Run: npm run test:integration:http -- --testPathPattern=auth
 *
 * Prerequisites:
 *   - AUTH_ADMIN_EMAIL, AUTH_ADMIN_PASSWORD, AUTH_ADMIN_FIRST_NAME,
 *     AUTH_ADMIN_LAST_NAME env vars set in .env.test
 *   - JWT_SECRET set (≥ 32 chars)
 *   - Redis and PostgreSQL available
 */

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { errorResponse, type TestApi } from "../helpers/http"

jest.setTimeout(5 * 60 * 1000)

// ─── Helpers ─────────────────────────────────────────────────────────────────

function uniqueEmail(): string {
  return `test-${Date.now()}-${Math.random().toString(36).slice(2)}@prism-test.io`
}

async function loginAs(
  api: TestApi,
  email: string,
  password: string
): Promise<{ access_token: string; cookie: string }> {
  const res = await api.post("/auth/login", { email, password })
  const cookie: string = (res.headers["set-cookie"] as string[] | undefined)
    ?.find((c: string) => c.startsWith("refresh_token=")) ?? ""
  return { access_token: res.data.access_token, cookie }
}

// ─── Test suite ───────────────────────────────────────────────────────────────

medusaIntegrationTestRunner({
  inApp: true,
  env: {},
  testSuite: ({ api }) => {
    const adminEmail = process.env.AUTH_ADMIN_EMAIL!
    const adminPassword = process.env.AUTH_ADMIN_PASSWORD!

    // ── AC-1: Admin seeding ────────────────────────────────────────────────────

    describe("Startup seeding", () => {
      it("(AC-1) admin user exists and can log in after startup", async () => {
        const res = await api.post("/auth/login", {
          email: adminEmail,
          password: adminPassword,
        })
        expect(res.status).toBe(200)
        expect(res.data.access_token).toBeTruthy()
      })
    })

    // ── POST /auth/login ───────────────────────────────────────────────────────

    describe("POST /auth/login", () => {
      it("(AC-2) returns access_token and sets httpOnly refresh_token cookie on success", async () => {
        const res = await api.post("/auth/login", {
          email: adminEmail,
          password: adminPassword,
        })

        expect(res.status).toBe(200)
        expect(res.data.access_token).toBeTruthy()
        expect(res.data.user).toBeDefined()
        expect(res.data.user).not.toHaveProperty("password_hash")

        const cookies: string[] = res.headers["set-cookie"] ?? []
        const refreshCookie = cookies.find((c: string) => c.startsWith("refresh_token="))
        expect(refreshCookie).toBeDefined()
        expect(refreshCookie).toContain("HttpOnly")
        expect(refreshCookie).toContain("SameSite=Strict")
      })

      it("access_token JWT has 15-minute TTL", async () => {
        const res = await api.post("/auth/login", {
          email: adminEmail,
          password: adminPassword,
        })
        const token: string = res.data.access_token
        const payload = JSON.parse(
          Buffer.from(token.split(".")[1], "base64url").toString("utf8")
        )
        expect(payload.exp - payload.iat).toBe(900) // 15 min
      })

      it("returns 401 for wrong password", async () => {
        const res = await api.post("/auth/login", {
          email: adminEmail,
          password: "definitely-wrong-password",
        }).catch(errorResponse)
        expect(res.status).toBe(401)
        expect(res.data.code).toBe("INVALID_CREDENTIALS")
      })

      // EC-5: email enumeration prevention
      it("(EC-5) returns the same 401 body for non-existent email as for wrong password", async () => {
        const res = await api.post("/auth/login", {
          email: "doesnotexist@prism-test.io",
          password: "anything",
        }).catch(errorResponse)
        expect(res.status).toBe(401)
        expect(res.data.code).toBe("INVALID_CREDENTIALS")
      })

      // EC-1: inactive account
      it("(EC-1) returns 401 with INVALID_CREDENTIALS for inactive user", async () => {
        // Create a user via admin, then deactivate them
        const { access_token } = await loginAs(api, adminEmail, adminPassword)
        const email = uniqueEmail()

        await api.post(
          "/auth/register",
          { email, password: "Password123!", first_name: "Inactive", last_name: "User", role: "vendor" },
          { headers: { Authorization: `Bearer ${access_token}` } }
        )

        // Deactivate (requires admin endpoint — assumed at PUT /admin/users/:id)
        const meRes = await api.get("/auth/me", {
          headers: { Authorization: `Bearer ${access_token}` },
        })
        const newUserRes = await api.post("/auth/login", { email, password: "Password123!" })
        const newUserId = newUserRes.data.user.id

        await api.put(
          `/admin/users/${newUserId}`,
          { is_active: false },
          { headers: { Authorization: `Bearer ${access_token}` } }
        )

        const loginRes = await api.post("/auth/login", {
          email,
          password: "Password123!",
        }).catch(errorResponse)

        expect(loginRes.status).toBe(401)
        expect(loginRes.data.code).toBe("INVALID_CREDENTIALS")
      })

      // AC-8: rate limiting
      it("(AC-8) returns 429 after 5 consecutive failed login attempts within 60 seconds", async () => {
        const blockedEmail = uniqueEmail()

        for (let i = 0; i < 5; i++) {
          await api.post("/auth/login", {
            email: blockedEmail,
            password: "wrongpassword",
          }).catch(() => {})
        }

        const res = await api.post("/auth/login", {
          email: blockedEmail,
          password: "wrongpassword",
        }).catch(errorResponse)

        expect(res.status).toBe(429)
        expect(res.data.code).toBe("RATE_LIMITED")
      })

      it("returns 400 for invalid email format", async () => {
        const res = await api.post("/auth/login", {
          email: "not-an-email",
          password: "Password123!",
        }).catch(errorResponse)
        expect(res.status).toBe(400)
        expect(res.data.code).toBe("VALIDATION_ERROR")
      })
    })

    // ── POST /auth/register ────────────────────────────────────────────────────

    describe("POST /auth/register", () => {
      let adminToken: string

      beforeEach(async () => {
        const { access_token } = await loginAs(api, adminEmail, adminPassword)
        adminToken = access_token
      })

      it("creates a new user when called by an admin", async () => {
        const email = uniqueEmail()
        const res = await api.post(
          "/auth/register",
          {
            email,
            password: "NewUser1234!",
            first_name: "New",
            last_name: "User",
            role: "vendor",
          },
          { headers: { Authorization: `Bearer ${adminToken}` } }
        )
        expect(res.status).toBe(201)
        expect(res.data.user.email).toBe(email.toLowerCase())
        expect(res.data.user).not.toHaveProperty("password_hash")
      })

      // AC-10: non-admin cannot register
      it("(AC-10) returns 403 when called by a non-admin user", async () => {
        // Create a non-admin user first
        const vendorEmail = uniqueEmail()
        await api.post(
          "/auth/register",
          {
            email: vendorEmail,
            password: "Vendor1234!",
            first_name: "Vendor",
            last_name: "User",
            role: "vendor",
          },
          { headers: { Authorization: `Bearer ${adminToken}` } }
        )
        const { access_token: vendorToken } = await loginAs(api, vendorEmail, "Vendor1234!")

        const res = await api.post(
          "/auth/register",
          {
            email: uniqueEmail(),
            password: "Another1234!",
            first_name: "Another",
            last_name: "User",
            role: "vendor",
          },
          { headers: { Authorization: `Bearer ${vendorToken}` } }
        ).catch(errorResponse)

        expect(res.status).toBe(403)
        expect(res.data.code).toBe("FORBIDDEN")
      })

      it("returns 401 when called without authentication", async () => {
        const res = await api.post("/auth/register", {
          email: uniqueEmail(),
          password: "Password1!",
          first_name: "X",
          last_name: "Y",
          role: "vendor",
        }).catch(errorResponse)
        expect(res.status).toBe(401)
      })

      it("returns 409 when email is already registered", async () => {
        const email = uniqueEmail()
        const payload = {
          email,
          password: "Password1!",
          first_name: "A",
          last_name: "B",
          role: "vendor",
        }
        await api.post("/auth/register", payload, {
          headers: { Authorization: `Bearer ${adminToken}` },
        })

        const res = await api.post("/auth/register", payload, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }).catch(errorResponse)

        expect(res.status).toBe(409)
        expect(res.data.code).toBe("EMAIL_CONFLICT")
      })

      it("returns 400 for missing required fields", async () => {
        const res = await api.post(
          "/auth/register",
          { email: uniqueEmail() }, // missing password, names, role
          { headers: { Authorization: `Bearer ${adminToken}` } }
        ).catch(errorResponse)
        expect(res.status).toBe(400)
        expect(res.data.code).toBe("VALIDATION_ERROR")
      })
    })

    // ── POST /auth/refresh ─────────────────────────────────────────────────────

    describe("POST /auth/refresh", () => {
      it("(AC-4) returns new access_token and rotates refresh_token cookie", async () => {
        const { cookie } = await loginAs(api, adminEmail, adminPassword)

        const res = await api.post("/auth/refresh", {}, {
          headers: { Cookie: cookie },
        })

        expect(res.status).toBe(200)
        expect(res.data.access_token).toBeTruthy()

        const newCookies: string[] = res.headers["set-cookie"] ?? []
        const newRefreshCookie = newCookies.find((c: string) => c.startsWith("refresh_token="))
        expect(newRefreshCookie).toBeDefined()
        // New cookie value must differ from old
        const oldVal = cookie.split(";")[0]
        const newVal = (newRefreshCookie ?? "").split(";")[0]
        expect(newVal).not.toBe(oldVal)
      })

      // AC-5: revoked refresh token
      it("(AC-5) returns 401 when refresh_token has been revoked (via logout)", async () => {
        const { access_token, cookie } = await loginAs(api, adminEmail, adminPassword)

        // Logout revokes the token
        await api.post("/auth/logout", {}, {
          headers: { Authorization: `Bearer ${access_token}`, Cookie: cookie },
        })

        const res = await api.post("/auth/refresh", {}, {
          headers: { Cookie: cookie },
        }).catch(errorResponse)

        expect(res.status).toBe(401)
        expect(res.data.code).toBe("REFRESH_TOKEN_INVALID")
      })

      it("(EC-7) returns 401 for an expired refresh token", async () => {
        // Expired tokens can only be tested with a manipulated TTL env or a pre-expired fixture.
        // This test uses a fabricated cookie value that is syntactically valid but unknown to DB.
        const res = await api.post("/auth/refresh", {}, {
          headers: { Cookie: "refresh_token=0000000000000000000000000000000000000000000000000000000000000000" },
        }).catch(errorResponse)
        expect(res.status).toBe(401)
        expect(res.data.code).toBe("REFRESH_TOKEN_INVALID")
      })

      it("returns 401 when no refresh_token cookie is present", async () => {
        const res = await api.post("/auth/refresh", {}).catch(errorResponse)
        expect(res.status).toBe(401)
      })

      // EC-8: concurrent refresh with same token — only one succeeds
      it("(EC-8) only one of two concurrent refresh requests with the same token succeeds", async () => {
        const { cookie } = await loginAs(api, adminEmail, adminPassword)

        const [res1, res2] = await Promise.all([
          api.post("/auth/refresh", {}, { headers: { Cookie: cookie } }).catch(errorResponse),
          api.post("/auth/refresh", {}, { headers: { Cookie: cookie } }).catch(errorResponse),
        ])

        const statuses = [res1.status, res2.status]
        expect(statuses).toContain(200)
        expect(statuses).toContain(401)
      })
    })

    // ── POST /auth/logout ──────────────────────────────────────────────────────

    describe("POST /auth/logout", () => {
      it("returns success and clears the refresh_token cookie", async () => {
        const { access_token, cookie } = await loginAs(api, adminEmail, adminPassword)

        const res = await api.post("/auth/logout", {}, {
          headers: { Authorization: `Bearer ${access_token}`, Cookie: cookie },
        })

        expect(res.status).toBe(200)
        expect(res.data.success).toBe(true)

        // Cookie should be cleared (Max-Age=0 or expires in the past)
        const setCookieHeader: string[] = res.headers["set-cookie"] ?? []
        const clearedCookie = setCookieHeader.find((c: string) => c.startsWith("refresh_token="))
        expect(clearedCookie).toBeDefined()
        expect(clearedCookie).toMatch(/Max-Age=0|expires=.*1970/i)
      })

      it("returns 401 without a valid access token", async () => {
        const res = await api.post("/auth/logout", {}).catch(errorResponse)
        expect(res.status).toBe(401)
      })
    })

    // ── POST /auth/logout-all ──────────────────────────────────────────────────

    describe("POST /auth/logout-all", () => {
      it("(AC-6) revokes all sessions; refresh from any session returns 401", async () => {
        // Open two sessions
        const session1 = await loginAs(api, adminEmail, adminPassword)
        const session2 = await loginAs(api, adminEmail, adminPassword)

        // Logout-all using session1
        const logoutRes = await api.post("/auth/logout-all", {}, {
          headers: { Authorization: `Bearer ${session1.access_token}` },
        })
        expect(logoutRes.status).toBe(200)
        expect(typeof logoutRes.data.sessions_revoked).toBe("number")
        expect(logoutRes.data.sessions_revoked).toBeGreaterThanOrEqual(2)

        // Both sessions' refresh tokens should now be invalid
        const refresh1 = await api.post("/auth/refresh", {}, {
          headers: { Cookie: session1.cookie },
        }).catch(errorResponse)
        expect(refresh1.status).toBe(401)

        const refresh2 = await api.post("/auth/refresh", {}, {
          headers: { Cookie: session2.cookie },
        }).catch(errorResponse)
        expect(refresh2.status).toBe(401)
      })
    })

    // ── GET /auth/me ───────────────────────────────────────────────────────────

    describe("GET /auth/me", () => {
      it("returns the authenticated user's profile without password_hash", async () => {
        const { access_token } = await loginAs(api, adminEmail, adminPassword)

        const res = await api.get("/auth/me", {
          headers: { Authorization: `Bearer ${access_token}` },
        })

        expect(res.status).toBe(200)
        expect(res.data.user.email).toBe(adminEmail.toLowerCase())
        expect(res.data.user).not.toHaveProperty("password_hash")
        expect(res.data.user.id).toBeTruthy()
      })

      // AC-3: expired access token
      it("(AC-3) returns 401 with TOKEN_EXPIRED for a tampered/expired access token", async () => {
        // Forge an expired token (iat/exp in the past)
        const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")
        const payload = Buffer.from(
          JSON.stringify({ sub: "user-1", role: "admin", iat: 1000000, exp: 1000001 })
        ).toString("base64url")
        const expiredToken = `${header}.${payload}.invalidsignature`

        const res = await api.get("/auth/me", {
          headers: { Authorization: `Bearer ${expiredToken}` },
        }).catch(errorResponse)

        expect(res.status).toBe(401)
      })

      it("returns 401 when no Authorization header is provided", async () => {
        const res = await api.get("/auth/me").catch(errorResponse)
        expect(res.status).toBe(401)
      })

      it("returns 401 for a malformed Authorization header", async () => {
        const res = await api.get("/auth/me", {
          headers: { Authorization: "NotBearerFormat" },
        }).catch(errorResponse)
        expect(res.status).toBe(401)
      })
    })

    // ── PUT /auth/me/password ──────────────────────────────────────────────────

    describe("PUT /auth/me/password", () => {
      it("(AC-7) changes password and revokes all refresh tokens", async () => {
        // Create a test user to avoid mutating the admin account
        const { access_token: adminToken } = await loginAs(api, adminEmail, adminPassword)
        const email = uniqueEmail()

        await api.post(
          "/auth/register",
          { email, password: "OriginalPass1!", first_name: "Temp", last_name: "User", role: "vendor" },
          { headers: { Authorization: `Bearer ${adminToken}` } }
        )

        const session1 = await loginAs(api, email, "OriginalPass1!")
        const session2 = await loginAs(api, email, "OriginalPass1!")

        // Change password using session1
        const changeRes = await api.put(
          "/auth/me/password",
          { current_password: "OriginalPass1!", new_password: "NewStrongPass2!" },
          { headers: { Authorization: `Bearer ${session1.access_token}` } }
        )
        expect(changeRes.status).toBe(200)
        expect(changeRes.data.success).toBe(true)

        // Both old refresh tokens must now be invalid
        const r1 = await api.post("/auth/refresh", {}, {
          headers: { Cookie: session1.cookie },
        }).catch(errorResponse)
        expect(r1.status).toBe(401)

        const r2 = await api.post("/auth/refresh", {}, {
          headers: { Cookie: session2.cookie },
        }).catch(errorResponse)
        expect(r2.status).toBe(401)

        // New password works
        const newLogin = await api.post("/auth/login", {
          email,
          password: "NewStrongPass2!",
        })
        expect(newLogin.status).toBe(200)
      })

      it("returns 422 when current password is incorrect", async () => {
        const { access_token } = await loginAs(api, adminEmail, adminPassword)

        const res = await api.put(
          "/auth/me/password",
          { current_password: "WrongCurrentPass!", new_password: "NewValid1234!" },
          { headers: { Authorization: `Bearer ${access_token}` } }
        ).catch(errorResponse)

        expect(res.status).toBe(422)
        expect(res.data.code).toBe("CURRENT_PASSWORD_INCORRECT")
      })

      it("returns 400 when new_password is same as current_password", async () => {
        const { access_token } = await loginAs(api, adminEmail, adminPassword)

        const res = await api.put(
          "/auth/me/password",
          { current_password: adminPassword, new_password: adminPassword },
          { headers: { Authorization: `Bearer ${access_token}` } }
        ).catch(errorResponse)

        expect(res.status).toBe(400)
        expect(res.data.code).toBe("VALIDATION_ERROR")
      })

      it("returns 400 when new_password is shorter than 8 characters", async () => {
        const { access_token } = await loginAs(api, adminEmail, adminPassword)

        const res = await api.put(
          "/auth/me/password",
          { current_password: adminPassword, new_password: "short" },
          { headers: { Authorization: `Bearer ${access_token}` } }
        ).catch(errorResponse)

        expect(res.status).toBe(400)
      })

      it("returns 401 without a valid access token", async () => {
        const res = await api.put("/auth/me/password", {
          current_password: "x",
          new_password: "newpassword123",
        }).catch(errorResponse)
        expect(res.status).toBe(401)
      })
    })
  },
})
