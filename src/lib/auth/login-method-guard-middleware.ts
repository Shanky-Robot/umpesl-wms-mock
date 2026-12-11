/**
 * 018 — server-side login-method enforcement on the Medusa emailpass route.
 *
 * `POST /auth/admin/emailpass` mints the Medusa JWT that every `/admin/*` call
 * authorizes on — and it lives OUTSIDE better-auth, so the engine's sign-in
 * hooks can't see it. This middleware guards it: if the account's stored policy
 * (`auth_identity.app_metadata.login_policy`) does not permit `emailpass`, the
 * password sign-in is rejected before a JWT is issued.
 *
 * Fail-open + log, matching the ban-enforcement middleware: a transient lookup
 * fault must not lock legitimate users out. The restriction is defence over an
 * already-valid credential, and the engine hook + bridge provide additional
 * coverage — a brief enforcement gap on a DB blip is the safer trade-off than a
 * hard lockout. Absent policy ⇒ pass through (no restriction).
 */

import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { ApiErrorCode, sendError } from "../api-errors"
import { logger } from "../logger"
import { isMethodAllowed } from "./login-methods"
import { readLoginPolicyForEmail } from "./login-policy-lookup"

export async function loginMethodGuardMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): Promise<void> {
  const email = (req.body as { email?: unknown })?.email
  if (typeof email !== "string" || !email.trim()) {
    next()
    return
  }

  try {
    const policy = await readLoginPolicyForEmail(req.scope, email)
    if (policy && !isMethodAllowed(policy, "emailpass")) {
      logger.warn(
        `[login-method-guard] blocked emailpass sign-in for a restricted account`
      )
      sendError(
        res,
        ApiErrorCode.FORBIDDEN,
        "Email & password sign-in is not permitted for this account. Use one of the allowed sign-in methods.",
        403
      )
      return
    }
  } catch (error) {
    // Fail-open + log (see module header).
    logger.error(
      `[login-method-guard] policy check failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  next()
}
