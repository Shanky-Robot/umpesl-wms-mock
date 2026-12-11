/**
 * Small DI helpers for registering plain values in the Medusa container.
 *
 * `awilix` is a transitive dependency of the framework and is not resolvable
 * from this package, so importing `asValue` from it works in some environments
 * and fails in others. An awilix resolver is just an object with a `resolve`
 * method, so the container accepts this one everywhere.
 */

export interface ValueResolver<T> {
  resolve(): T
}

/** Register an already-constructed instance under a container key. */
export function asValue<T>(value: T): ValueResolver<T> {
  return { resolve: () => value }
}
