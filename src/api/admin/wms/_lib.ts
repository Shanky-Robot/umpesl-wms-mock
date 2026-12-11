import type { MedusaRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { WMS_MODULE, type WmsModuleService } from "../../../modules/wms"

/**
 * Shared bits for the WMS admin routes. Every route reaches data through the
 * module's `*Scoped` methods only, so the request's Project and scope
 * (tenant context) are applied to every read and write.
 */

/** The WMS module service for this request. */
export const wmsOf = (req: MedusaRequest) =>
  req.scope.resolve<WmsModuleService>(WMS_MODULE)

/** `?limit=&offset=` paging, capped. */
export const PageSchema = z.object({
  limit: z.coerce.number().int().positive().max(200).optional().default(50),
  offset: z.coerce.number().int().nonnegative().optional().default(0),
})

/** A checker's reason for sending a submission back (required). */
export const RejectSchema = z.object({
  reason: z.string().trim().min(1, "Give a reason"),
})

/**
 * The scope path of a node named by id (`circ_` / `ulb_` / `dma_` / `sdma_`),
 * fetched through the caller's own scope — a node they cannot see is "not
 * found".
 */
export async function nodePath(req: MedusaRequest, nodeId: string): Promise<string> {
  const wms = wmsOf(req)
  if (nodeId.startsWith("circ_")) return (await wms.retrieveCircleScoped(nodeId)).scope_path
  if (nodeId.startsWith("ulb_")) return (await wms.retrieveUlbScoped(nodeId)).scope_path
  if (nodeId.startsWith("sdma_")) return (await wms.retrieveSubDmaScoped(nodeId)).scope_path
  if (nodeId.startsWith("dma_")) return (await wms.retrieveDmaScoped(nodeId)).scope_path
  throw new MedusaError(MedusaError.Types.NOT_FOUND, "Area not found")
}

/**
 * `?node_id=` → filters for records AT OR UNDER that node. The caller's own
 * scope still applies on top (a Circle a ULB Admin sees as context narrows
 * nothing beyond their ULB). Returns `{}` without `node_id`.
 */
export async function nodeFilter(
  req: MedusaRequest
): Promise<Record<string, unknown>> {
  const nodeId = typeof req.query.node_id === "string" ? req.query.node_id : ""
  if (!nodeId) return {}
  const path = await nodePath(req, nodeId)
  // LIKE wildcards in ids (`_` is one) must match literally.
  const escaped = path.replace(/[\\%_]/g, (c) => `\\${c}`)
  return {
    $or: [{ scope_path: path }, { scope_path: { $like: `${escaped}/%` } }],
  }
}

/** Keep only the listed string query parameters, for list filters. */
export function pickFilters(
  query: Record<string, unknown>,
  keys: readonly string[]
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const key of keys) {
    const value = query[key]
    if (typeof value === "string" && value) out[key] = value
  }
  return out
}
