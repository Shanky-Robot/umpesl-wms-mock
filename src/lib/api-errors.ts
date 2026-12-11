import type { MedusaResponse } from "@medusajs/framework/http"
import type { ZodError } from "zod"

export enum ApiErrorCode {
  RESOURCE_NOT_FOUND = "RESOURCE_NOT_FOUND",
  VALIDATION_ERROR = "VALIDATION_ERROR",
  INVALID_STATE = "INVALID_STATE",
  UNAUTHORIZED = "UNAUTHORIZED",
  FORBIDDEN = "FORBIDDEN",
  CONFLICT = "CONFLICT",
  CONCURRENCY_CONFLICT = "CONCURRENCY_CONFLICT",
  RATE_LIMITED = "RATE_LIMITED",
  SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE",
  INTERNAL_ERROR = "INTERNAL_ERROR",
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode
    message: string
    status: number
    requestId?: string
    details?: Record<string, unknown>
  }
}

export class ApiError extends Error {
  readonly __isApiError = true
  readonly code: ApiErrorCode
  readonly statusCode: number
  readonly details?: Record<string, unknown>

  constructor(
    code: ApiErrorCode,
    message: string,
    statusCode: number,
    details?: Record<string, unknown>,
  ) {
    super(message)
    this.code = code
    this.statusCode = statusCode
    this.details = details
  }

  static notFound(message: string, details?: Record<string, unknown>) {
    return new ApiError(ApiErrorCode.RESOURCE_NOT_FOUND, message, 404, details)
  }

  static badRequest(message: string, details?: Record<string, unknown>) {
    return new ApiError(ApiErrorCode.VALIDATION_ERROR, message, 400, details)
  }

  static invalidState(message: string, details?: Record<string, unknown>) {
    return new ApiError(ApiErrorCode.INVALID_STATE, message, 400, details)
  }

  static unauthorized(message = "Authentication required") {
    return new ApiError(ApiErrorCode.UNAUTHORIZED, message, 401)
  }

  static forbidden(message: string, details?: Record<string, unknown>) {
    return new ApiError(ApiErrorCode.FORBIDDEN, message, 403, details)
  }

  static conflict(message: string, details?: Record<string, unknown>) {
    return new ApiError(ApiErrorCode.CONFLICT, message, 409, details)
  }

  static rateLimited(message: string, details?: Record<string, unknown>) {
    return new ApiError(ApiErrorCode.RATE_LIMITED, message, 429, details)
  }

  static serviceUnavailable(message = "Service unavailable") {
    return new ApiError(ApiErrorCode.SERVICE_UNAVAILABLE, message, 503)
  }

  static internal(message = "An unexpected error occurred") {
    return new ApiError(ApiErrorCode.INTERNAL_ERROR, message, 500)
  }

  static isApiError(error: unknown): error is ApiError {
    return (
      error instanceof ApiError ||
      (error != null &&
        typeof error === "object" &&
        (error as ApiError).__isApiError === true)
    )
  }
}

/**
 * Send a standardized error response: `{ error: { code, message, status, details? } }`
 */
export function sendError(
  res: MedusaResponse,
  code: ApiErrorCode,
  message: string,
  status: number,
  details?: Record<string, unknown>,
): void {
  const body: ApiErrorBody = {
    error: { code, message, status },
  }
  const rawRequestId: unknown = res.locals?.requestId
  const requestId = typeof rawRequestId === "string" ? rawRequestId : undefined
  if (requestId) {
    body.error.requestId = requestId
  }
  if (details) {
    body.error.details = details
  }
  res.status(status).json(body)
}

/**
 * Send a Zod validation error with per-field details.
 */
export function sendZodError(res: MedusaResponse, zodError: ZodError): void {
  const fields = zodError.errors.map((e) => ({
    path: e.path.join("."),
    message: e.message,
  }))
  sendError(res, ApiErrorCode.VALIDATION_ERROR, "Request validation failed", 400, { fields })
}
