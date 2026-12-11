/**
 * Typed helpers for HTTP integration tests.
 *
 * The integration runner's `api` is an axios-style client. Expected HTTP
 * errors (403, 404, …) reject with an error carrying `response`; specs turn
 * those back into a response with `.catch(errorResponse)` and assert on its
 * status — without typing the caught value as `any`.
 */

import type { MedusaSuiteOptions } from "@medusajs/test-utils"

/**
 * The integration runner's own `api` client type. @medusajs/test-utils
 * declares it loosely (response bodies are untyped JSON); helpers that receive
 * the runner's client take this, so specs read response bodies as the runner
 * provides them rather than through a type invented here.
 */
export type TestApi = MedusaSuiteOptions["api"]

/** The parts of an HTTP response the specs read. */
export interface HttpResponse<T = Record<string, unknown>> {
  status: number
  data: T
  headers?: Record<string, unknown>
}

/** Request options a spec passes (headers, response type). */
export type HttpConfig = Record<string, unknown>

/** The test client the integration runner provides (axios-style). */
export interface HttpClient {
  get: (url: string, config?: HttpConfig) => Promise<HttpResponse>
  post: (url: string, body?: unknown, config?: HttpConfig) => Promise<HttpResponse>
  put: (url: string, body?: unknown, config?: HttpConfig) => Promise<HttpResponse>
  patch: (url: string, body?: unknown, config?: HttpConfig) => Promise<HttpResponse>
  delete: (url: string, config?: HttpConfig) => Promise<HttpResponse>
}

/**
 * `.catch(errorResponse)` — resolve an expected HTTP error to its response so
 * the spec can assert on `status`. Re-throws anything that isn't an HTTP error
 * (a network failure, a bug), so those still fail the test loudly.
 */
export function errorResponse(err: unknown): HttpResponse {
  const response = (err as { response?: HttpResponse } | null)?.response
  if (!response) {
    throw err
  }
  return response
}
