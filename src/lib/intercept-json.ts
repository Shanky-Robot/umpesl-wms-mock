/**
 * Replace `res.json` with an interceptor, without `any`.
 *
 * Several middlewares inspect or rewrite a route's JSON response before it is
 * sent (token issuance, 2FA gating, field filtering, audit, logging). Express
 * types `res.json` as a synchronous `(body?) => Response`, while interceptors
 * are often async and must treat the body as `unknown` — anything can be sent.
 * This is the one place that reconciles the two; callers narrow the body to
 * the fields they read.
 */

import type { MedusaResponse } from "@medusajs/framework/http"

/**
 * Install `intercept` as `res.json`. It receives the body the route sent and
 * must eventually call the original sender (captured before installing) —
 * typically `return send(body)`.
 */
export function interceptJson(
  res: MedusaResponse,
  intercept: (body: unknown) => unknown,
): void {
  res.json = intercept as MedusaResponse["json"]
}
