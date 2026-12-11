import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
/**
 * D.7 — revocation immediacy suite (refresh path).
 *
 * Guarantee: a banned / revoked principal cannot re-mint an access token via
 * POST /auth/token/refresh (D.4). The block check runs BEFORE rotation + mint,
 * so a blocked refresh neither issues a JWT nor consumes the refresh token.
 */

jest.mock("../../../../../lib/auth/refresh-tokens", () => ({
  validateRefreshToken: jest.fn(),
  revokeRefreshToken: jest.fn(async () => undefined),
  issueRefreshToken: jest.fn(async () => "new-refresh-token"),
}))

jest.mock("../../../../../lib/auth/ban-enforcement", () => ({
  checkPrincipalBlocked: jest.fn(),
}))

jest.mock(
  "@medusajs/medusa/api/auth/utils/generate-jwt-token",
  () => ({ generateJwtTokenForAuthIdentity: jest.fn(async () => "new-jwt") }),
  { virtual: true }
)

import { Modules, ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { generateJwtTokenForAuthIdentity } from "@medusajs/medusa/api/auth/utils/generate-jwt-token"
import {
  validateRefreshToken,
  revokeRefreshToken,
  issueRefreshToken,
} from "../../../../../lib/auth/refresh-tokens"
import { checkPrincipalBlocked } from "../../../../../lib/auth/ban-enforcement"
import { POST } from "../route"

const STORED = { user_id: "u1", auth_identity_id: "a1" }

function makeReqRes(refreshToken = "rt") {
  const scope = {
    resolve: jest.fn((key: unknown) => {
      if (key === Modules.AUTH) {
        return { retrieveAuthIdentity: jest.fn(async () => ({ id: "a1" })) }
      }
      if (key === ContainerRegistrationKeys.CONFIG_MODULE) {
        return {
          projectConfig: {
            http: { jwtSecret: "s", jwtExpiresIn: "15m", jwtOptions: {} },
          },
        }
      }
      return { recordRefreshToken: jest.fn() } // UAM (best-effort)
    }),
  }
  const req = {
    body: { refresh_token: refreshToken },
    scope,
    headers: { "user-agent": "jest" },
    ip: "127.0.0.1",
  } as unknown as MedusaRequest
  const res: MedusaResponse = {
    status: jest.fn(() => res),
    json: jest.fn(() => res),
  } as unknown as MedusaResponse
  return { req, res }
}

beforeEach(() => jest.clearAllMocks())

describe("POST /auth/token/refresh — revocation gate (D.4)", () => {
  it("rejects a BANNED principal with 401 and does NOT rotate or mint", async () => {
    ;(validateRefreshToken as jest.Mock).mockResolvedValue(STORED)
    ;(checkPrincipalBlocked as jest.Mock).mockResolvedValue({
      blocked: true,
      reason: "banned",
    })

    const { req, res } = makeReqRes()
    await POST(req, res)

    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/banned/i) })
    )
    // no mint, no rotation, no new refresh token
    expect(revokeRefreshToken).not.toHaveBeenCalled()
    expect(generateJwtTokenForAuthIdentity).not.toHaveBeenCalled()
    expect(issueRefreshToken).not.toHaveBeenCalled()
  })

  it("rejects a REVOKED principal with 401 ('session revoked')", async () => {
    ;(validateRefreshToken as jest.Mock).mockResolvedValue(STORED)
    ;(checkPrincipalBlocked as jest.Mock).mockResolvedValue({
      blocked: true,
      reason: "revoked",
    })

    const { req, res } = makeReqRes()
    await POST(req, res)

    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/revoked/i) })
    )
    expect(generateJwtTokenForAuthIdentity).not.toHaveBeenCalled()
  })

  it("mints for a clean principal (gate open → rotate + issue)", async () => {
    ;(validateRefreshToken as jest.Mock).mockResolvedValue(STORED)
    ;(checkPrincipalBlocked as jest.Mock).mockResolvedValue({ blocked: false })

    const { req, res } = makeReqRes()
    await POST(req, res)

    expect(checkPrincipalBlocked).toHaveBeenCalledWith(req.scope, "u1")
    expect(revokeRefreshToken).toHaveBeenCalled()
    expect(generateJwtTokenForAuthIdentity).toHaveBeenCalled()
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ token: "new-jwt" })
    )
  })

  it("401s an invalid/expired refresh token before ever checking block state", async () => {
    ;(validateRefreshToken as jest.Mock).mockResolvedValue(null)

    const { req, res } = makeReqRes()
    await POST(req, res)

    expect(res.status).toHaveBeenCalledWith(401)
    expect(checkPrincipalBlocked).not.toHaveBeenCalled()
  })
})
