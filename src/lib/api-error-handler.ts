import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/utils"
import { ApiError, ApiErrorCode, sendError } from "./api-errors"
import { errorMessage } from "./errors"

/* PostgreSQL error codes we translate into semantic errors */
enum PgCode {
  DUPLICATE = "23505",
  FOREIGN_KEY = "23503",
  SERIALIZATION = "40001",
  NULL_VIOLATION = "23502",
}

/** Fields a PostgreSQL driver error carries (all optional — any error can arrive). */
interface PgDriverError {
  code?: string
  table?: string
  detail?: string
  column?: string
  message?: string
}

/**
 * Convert a raw PostgreSQL driver error to a MedusaError.
 * Adapted from @medusajs/framework's exception-formatter.
 */
function formatPgError(err: unknown): unknown {
  if (typeof err !== "object" || err === null) {
    return err
  }
  const pg = err as PgDriverError
  switch (pg.code) {
    case PgCode.DUPLICATE:
      return new MedusaError(
        MedusaError.Types.DUPLICATE_ERROR,
        `${pg.table?.charAt(0).toUpperCase()}${pg.table?.slice(1)} already exists`,
      )
    case PgCode.FOREIGN_KEY:
      return new MedusaError(
        MedusaError.Types.NOT_FOUND,
        pg.detail ?? "Referenced record not found",
      )
    case PgCode.SERIALIZATION:
      return new MedusaError(
        MedusaError.Types.CONFLICT,
        pg.detail ?? pg.message ?? "Serialization failure",
      )
    case PgCode.NULL_VIOLATION:
      return new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Missing required field: ${pg.column}`,
      )
    default:
      return err
  }
}

/** A Zod-style validation error: an `issues` list of path + message. */
function isValidationIssueError(
  err: unknown,
): err is { issues: Array<{ path: Array<string | number>; message: string }> } {
  return (
    typeof err === "object" &&
    err !== null &&
    Array.isArray((err as { issues?: unknown }).issues)
  )
}

/** Map MedusaError.Types to our ApiErrorCode + HTTP status */
function mapMedusaType(type: string): { code: ApiErrorCode; status: number } {
  switch (type) {
    case MedusaError.Types.NOT_FOUND:
      return { code: ApiErrorCode.RESOURCE_NOT_FOUND, status: 404 }
    case MedusaError.Types.UNAUTHORIZED:
      return { code: ApiErrorCode.UNAUTHORIZED, status: 401 }
    case MedusaError.Types.NOT_ALLOWED:
    case MedusaError.Types.INVALID_DATA:
      return { code: ApiErrorCode.VALIDATION_ERROR, status: 400 }
    case MedusaError.Types.INVALID_ARGUMENT:
      return { code: ApiErrorCode.VALIDATION_ERROR, status: 400 }
    case MedusaError.Types.UNEXPECTED_STATE:
      return { code: ApiErrorCode.INVALID_STATE, status: 400 }
    case MedusaError.Types.CONFLICT:
      return { code: ApiErrorCode.CONFLICT, status: 409 }
    case MedusaError.Types.DUPLICATE_ERROR:
      return { code: ApiErrorCode.CONFLICT, status: 409 }
    case MedusaError.Types.DB_ERROR:
      return { code: ApiErrorCode.INTERNAL_ERROR, status: 500 }
    default:
      return { code: ApiErrorCode.INTERNAL_ERROR, status: 500 }
  }
}

/**
 * Custom global error handler that returns:
 *   `{ error: { code, message, status, details? } }`
 *
 * Register in middlewares.ts via defineMiddlewares({ errorHandler: customErrorHandler, ... })
 */
export function customErrorHandler(
  rawErr: unknown,
  req: MedusaRequest,
  res: MedusaResponse,
  _next: MedusaNextFunction,
): void {
  const logger = req.scope
    ? req.scope.resolve(ContainerRegistrationKeys.LOGGER)
    : console

  // Convert PostgreSQL driver errors first
  const err = formatPgError(rawErr)

  // 1. Our own ApiError
  if (ApiError.isApiError(err)) {
    if (err.statusCode >= 500) logger.error(err)
    sendError(res, err.code, err.message, err.statusCode, err.details)
    return
  }

  // 2. MedusaError (framework / service layer)
  if (MedusaError.isMedusaError(err)) {
    const mapped = mapMedusaType(err.type)
    if (mapped.status >= 500) logger.error(err)
    sendError(res, mapped.code, err.message, mapped.status)
    return
  }

  // 3. ZodError (thrown but not caught by route)
  if (isValidationIssueError(err)) {
    const fields = err.issues.map((i) => ({
      path: i.path.join("."),
      message: i.message,
    }))
    sendError(res, ApiErrorCode.VALIDATION_ERROR, "Request validation failed", 400, { fields })
    return
  }

  // 4. Unknown / unexpected error
  logger.error(err instanceof Error ? err : errorMessage(err))
  sendError(res, ApiErrorCode.INTERNAL_ERROR, "An unexpected error occurred", 500)
}
