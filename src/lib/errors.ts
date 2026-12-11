/**
 * Helpers for working with caught errors without `any`.
 *
 * A `catch` binding is `unknown` — anything can be thrown — so read it through
 * these instead of annotating it `any`.
 */

/** A readable message for any thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message
  }
  if (typeof err === "string") {
    return err
  }
  const message = (err as { message?: unknown } | null)?.message
  return typeof message === "string" ? message : String(err)
}

/** A string property of a thrown value (e.g. a driver's `code`), if present. */
export function errorProperty(err: unknown, key: string): string | undefined {
  if (typeof err !== "object" || err === null) {
    return undefined
  }
  const value = (err as Record<string, unknown>)[key]
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : undefined
}
