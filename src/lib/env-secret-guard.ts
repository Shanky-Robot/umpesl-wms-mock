/**
 * env-secret-guard — pure, side-effect-free strong-secret helpers (D.6).
 *
 * Kept separate from `env.ts` (which validates `process.env` and can
 * `process.exit` at import) so these can be unit-tested in isolation.
 */

/**
 * Obviously-weak secret values that must never sign tokens / cookies in a
 * protected environment — the built-in `"supersecret"` default plus common
 * placeholders. Compared case-insensitively.
 */
export const WEAK_SECRET_VALUES = new Set([
  "supersecret",
  "secret",
  "changeme",
  "change-me",
  "password",
  "default",
  "insecure",
  "notsecret",
  "test",
  "dev",
  "development",
])

/** Minimum length + distinct-character entropy floor for a protected secret. */
export const MIN_SECRET_LENGTH = 32
export const MIN_SECRET_DISTINCT_CHARS = 8

/**
 * Pure strength check for a signing / cookie secret. Returns a human-readable
 * problem string, or `null` when the value is acceptable. Rejects known-weak
 * placeholders, values shorter than {@link MIN_SECRET_LENGTH}, and values so
 * repetitive they fall below {@link MIN_SECRET_DISTINCT_CHARS} distinct
 * characters (a cheap entropy proxy that catches `"aaaa…"` / `"abab…"` secrets
 * that would otherwise pass a length-only check).
 */
export function evaluateSecretStrength(value: string): string | null {
  if (WEAK_SECRET_VALUES.has(value.toLowerCase())) {
    return "must not use a weak/default value — set a strong random secret"
  }
  if (value.length < MIN_SECRET_LENGTH) {
    return `must be at least ${MIN_SECRET_LENGTH} characters`
  }
  if (new Set(value).size < MIN_SECRET_DISTINCT_CHARS) {
    return `is too low-entropy — needs at least ${MIN_SECRET_DISTINCT_CHARS} distinct characters`
  }
  return null
}

/**
 * A "protected" (non-dev) environment where weak secrets must fail boot.
 * Trips on `NODE_ENV=production` OR `APP_ENV` in {staging, production} — the
 * `APP_ENV` arm closes the D.1 audit gap where a staging/prod deploy that left
 * `NODE_ENV` at its "development" default silently accepted weak secrets.
 */
export function isProtectedEnvironment(
  nodeEnv?: string,
  appEnv?: string
): boolean {
  return (
    nodeEnv === "production" ||
    appEnv === "production" ||
    appEnv === "staging"
  )
}
