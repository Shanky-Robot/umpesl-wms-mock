/**
 * Thin shim — the Cerbos engine now ships from `@cortex/authz`.
 *
 * This re-exports a process-wide `CerbosService` instance under the original
 * path so existing importers (`import { cerbosService } from "../services/cerbos"`)
 * keep working unchanged. The previous local `CerbosService` duplicate — which
 * carried the same positional `checkPermissionWithContext` API — has been
 * retired as part of the Cerbos→core migration; callers now use the package's
 * options-object API.
 */
import { createCerbosService } from "@cortex/authz"

/** Process-wide Cerbos client (endpoint from `CERBOS_ENDPOINT`, default :3592). */
export const cerbosService = createCerbosService()
