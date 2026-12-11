import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { logger } from "./logger"
import { interceptJson } from "./intercept-json"

export function requestLoggingMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const start = Date.now()

  // Intercept res.json to capture the response body
  let responseBody: unknown = undefined
  const originalJson = res.json.bind(res)
  interceptJson(res, function (body: unknown) {
    responseBody = body
    return originalJson(body)
  })

  res.on("finish", () => {
    const duration = Date.now() - start
    const status = res.statusCode

    const lines = [
      `Method: ${req.method}`,
      `Path: ${req.path}`,
      `Duration: ${duration}ms`,
      `Status: ${status}`,
    ]

    const requestBody = req.body && typeof req.body === "object" && Object.keys(req.body).length > 0
      ? req.body
      : undefined

    if (requestBody !== undefined) {
      lines.push("")
      lines.push("Request:")
      lines.push(JSON.stringify(requestBody, null, 2))
    }

    if (responseBody !== undefined) {
      lines.push("")
      lines.push("Response:")
      lines.push(JSON.stringify(responseBody, null, 2))
    }

    const message = lines.join("\n")

    if (status >= 500) {
      logger.error(message)
    } else if (status >= 400) {
      logger.warn(message)
    } else {
      logger.info(message)
    }
  })

  next()
}
