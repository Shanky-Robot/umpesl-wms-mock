/**
 * Sanitize request/response bodies before persisting to the audit log.
 * Strips passwords, tokens, secrets, and other sensitive fields.
 */

const SENSITIVE_KEYS = new Set([
  "password",
  "password_confirmation",
  "current_password",
  "new_password",
  "token",
  "access_token",
  "refresh_token",
  "api_key",
  "api_secret",
  "secret",
  "secret_key",
  "authorization",
  "cookie",
  "session",
  "jwt",
  "otp",
  "pin",
  "credit_card",
  "card_number",
  "cvv",
  "ssn",
  "token_hash",
  "storage_key",
  "storage_bucket",
])

const REDACTED = "[REDACTED]"

/**
 * Deep-clone an object while replacing sensitive field values with "[REDACTED]".
 * Returns null if the input is null/undefined.
 */
export function sanitizeBody(
  body: unknown,
): Record<string, unknown> | null {
  if (body == null || typeof body !== "object") return null

  return sanitizeValue(body) as Record<string, unknown>
}

function sanitizeValue(value: unknown): unknown {
  if (value == null) return value
  if (typeof value !== "object") return value

  if (Array.isArray(value)) {
    return value.map(sanitizeValue)
  }

  const result: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      result[key] = REDACTED
    } else if (val != null && typeof val === "object") {
      result[key] = sanitizeValue(val)
    } else {
      result[key] = val
    }
  }
  return result
}

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase()
  if (SENSITIVE_KEYS.has(lower)) return true
  // Catch suffixed variants like auth_token, user_password, etc.
  for (const s of SENSITIVE_KEYS) {
    if (lower.endsWith(`_${s}`) || lower.startsWith(`${s}_`)) return true
  }
  return false
}
