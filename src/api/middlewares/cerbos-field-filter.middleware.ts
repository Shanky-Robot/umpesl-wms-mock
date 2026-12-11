import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import type { FieldAuthPrincipal } from "@cortex/authz"
import { UAM_MODULE } from "@cortex/uam"

import { filterResponseRecords } from "../../lib/field-filter-response"
import { logger } from "../../lib/logger"
import { cerbosFieldAuthService } from "../../services/authorization/cerbos-field-auth.service"
import { ensureUamFieldDefinitionProvider } from "../../services/authorization/uam-field-definition-provider"
import { interceptJson } from "../../lib/intercept-json"

/**
 * Field-level authorization decided by Cerbos from DATABASE grants.
 *
 * Every module's field policy is built by `dbDrivenFieldPolicy` (@cortex/authz):
 * public/internal fields are visible to all, confidential financial fields
 * need `<module>.view_financials` and other confidential fields
 * `<module>.view_sensitive` — grants that live in UAM's permission matrix and
 * are edited in Roles → Permissions. The UAM field registry supplies only the
 * field catalogue (names, sensitivity, category, editable, mask config).
 *
 * Both middlewares fail closed: if the principal or the decision cannot be
 * built, the response is withheld (503) / the write is refused (503) rather
 * than served unfiltered.
 */

/** Narrow UAM surface needed to build the field-auth principal. */
interface UamPrincipalSource {
  getUserRoleNames: (userId: string) => Promise<string[]>
  getUserAttributes: (userId: string) => Promise<Record<string, unknown>>
  getUserPermissions: (
    userId: string
  ) => Promise<Record<string, Record<string, boolean>>>
}

/**
 * Build the principal Cerbos field policies evaluate: roles plus the baseline
 * `user` role (the policies' grant rules are written against `user`), and the
 * permission matrix as `custom_permissions` — without it no grant such as
 * `view_financials` could ever match. Throws on lookup failure so callers can
 * fail closed.
 */
export async function buildFieldPrincipal(
  req: MedusaRequest,
  userId: string
): Promise<FieldAuthPrincipal> {
  const uam = req.scope.resolve<UamPrincipalSource>(UAM_MODULE)
  const [roleNames, attributes, permissions] = await Promise.all([
    uam.getUserRoleNames(userId),
    uam.getUserAttributes(userId),
    uam.getUserPermissions(userId),
  ])
  const roles = roleNames.includes("user") ? roleNames : [...roleNames, "user"]
  return {
    id: userId,
    roles,
    attributes: withoutUndefined({
      ...attributes,
      custom_permissions: permissions,
    }) as Record<string, unknown>,
  }
}

/**
 * Drop `undefined` values, recursively. Cerbos attributes travel as protobuf
 * `Value`s, which cannot encode `undefined` — UAM returns `department:
 * undefined` for any user without a department, and a single such key fails
 * the WHOLE field check ("cannot decode message google.protobuf.Value from
 * JSON undefined"). The field-auth service then falls back to sensitivity
 * defaults, hiding every confidential field from everyone, super_admin
 * included.
 */
export function withoutUndefined(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.filter((v) => v !== undefined).map(withoutUndefined)
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, withoutUndefined(v)])
    )
  }
  return value
}

function actorIdOf(req: MedusaRequest): string | undefined {
  return (req as MedusaRequest & { auth_context?: { actor_id?: string } })
    .auth_context?.actor_id
}

/**
 * Strip / mask fields the caller may not view, in every record of the JSON
 * response — whatever key the route uses (see lib/field-filter-response).
 *
 * @param module Field module, e.g. `"vendor_item"` (matches `field:<module>`).
 */
export function cerbosFieldFilterMiddleware(module: string) {
  return async (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction
  ): Promise<void> => {
    const actorId = actorIdOf(req)
    if (!actorId) {
      next()
      return
    }

    const originalJson = res.json.bind(res)

    interceptJson(res, async function (data: unknown) {
      if (res.statusCode >= 400) {
        return originalJson(data)
      }
      try {
        // The UAM field catalogue must be wired before any decision — the
        // static fallback has no entry for most modules and would hide nothing.
        ensureUamFieldDefinitionProvider(req.scope)
        const principal = await buildFieldPrincipal(req, actorId)
        const filtered = await filterResponseRecords(data, {
          filterArray: (records) =>
            cerbosFieldAuthService.filterArray({ records, principal, module }),
          filterOne: (record) =>
            cerbosFieldAuthService.filterData({ data: record, principal, module }),
        })
        return originalJson(filtered)
      } catch (error) {
        logger.error(
          `[CerbosFieldFilter] ${module}: ${
            error instanceof Error ? error.message : String(error)
          }`
        )
        // Fail closed: never serve unfiltered data when field auth fails.
        res.status(503)
        return originalJson({
          message: "Field-level authorization unavailable. Please try again later.",
          type: "service_unavailable",
        })
      }
    })

    next()
  }
}

/**
 * Drop fields the caller may not edit from a write payload before the route
 * sees it. Fields absent from the module's catalogue (child collections,
 * relation ids, metadata) pass through untouched.
 *
 * @param module Field module, e.g. `"vendor_item"`.
 */
export function cerbosFieldValidateMiddleware(module: string) {
  return async (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction
  ): Promise<void> => {
    const actorId = actorIdOf(req)
    const body = req.body as Record<string, unknown> | undefined
    if (
      !["PUT", "PATCH", "POST"].includes(req.method) ||
      !actorId ||
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      next()
      return
    }

    try {
      ensureUamFieldDefinitionProvider(req.scope)
      const principal = await buildFieldPrincipal(req, actorId)
      const { valid, rejected } = await cerbosFieldAuthService.validateUpdatePayload({
        payload: body,
        principal,
        module,
      })
      if (rejected.length > 0) {
        logger.warn(
          `[CerbosFieldValidate] ${actorId} may not edit ${module} fields: ${rejected.join(", ")}`
        )
        req.body = valid
        ;(req as MedusaRequest & { _rejectedFields?: string[] })._rejectedFields =
          rejected
      }
      next()
    } catch (error) {
      logger.error(
        `[CerbosFieldValidate] ${module}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      // Fail closed on writes: an unvalidated payload could change a field
      // the caller is not allowed to edit.
      res.status(503).json({
        message: "Field-level authorization unavailable. Please try again later.",
        type: "service_unavailable",
      })
    }
  }
}
