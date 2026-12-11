import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { randomUUID } from "crypto"

const HEADER = "x-request-id"

/**
 * Assigns a unique request ID to every request.
 * - Honors an incoming `X-Request-Id` header if present
 * - Otherwise generates a UUID v4
 * - Sets `req.requestId` (framework built-in field)
 * - Echoes the ID back via `X-Request-Id` response header
 */
export function requestIdMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = (req.headers[HEADER] as string) || randomUUID()
  req.requestId = id
  res.locals.requestId = id
  res.setHeader("X-Request-Id", id)
  next()
}
