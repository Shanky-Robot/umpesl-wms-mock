import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendZodError } from "../../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

const ExportQuerySchema = z.object({
  format: z.enum(["json", "csv"]).optional().default("json"),
  user_id: z.string().optional(),
  entity_type: z.string().optional(),
  http_method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
  action: z.string().optional(),
  response_status: z.coerce.number().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(1000),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * GET /admin/audit/export - Export audit logs as JSON or CSV
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const query = ExportQuerySchema.parse(req.query)

    const { logs } = await uamService.getAuditTrail({
      user_id: query.user_id,
      entity_type: query.entity_type,
      http_method: query.http_method,
      action: query.action,
      response_status: query.response_status,
      from: query.from,
      to: query.to,
      limit: query.limit,
      offset: query.offset,
    })

    if (query.format === "csv") {
      const headers = [
        "timestamp",
        "user_id",
        "action",
        "http_method",
        "entity_type",
        "entity_id",
        "response_status",
        "duration_ms",
        "has_changes",
        "ip_address",
      ]
      const csvRows = [headers.join(",")]

      for (const log of logs) {
        const row = [
          log.created_at,
          log.user_id,
          log.action,
          log.http_method,
          log.entity_type || "",
          log.entity_id || "",
          log.response_status,
          log.duration_ms ?? "",
          log.changes && Object.keys(log.changes).length > 0 ? "yes" : "no",
          log.ip_address || "",
        ]
        csvRows.push(row.map((v) => `"${v}"`).join(","))
      }

      res.setHeader("Content-Type", "text/csv")
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="audit-trail-${new Date().toISOString().slice(0, 10)}.csv"`,
      )
      res.send(csvRows.join("\n"))
    } else {
      res.setHeader("Content-Type", "application/json")
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="audit-trail-${new Date().toISOString().slice(0, 10)}.json"`,
      )
      res.json({ logs, exported_at: new Date().toISOString() })
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
