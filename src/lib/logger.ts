import winston from "winston"
import { env } from "./env"

const LOG_LEVELS: Record<string, string> = {
  development: "debug",
  staging: "info",
  production: "warn",
}

const level = LOG_LEVELS[env.APP_ENV] ?? "info"

const devFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: "HH:mm:ss" }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? " " + JSON.stringify(meta) : ""
    return `${timestamp} ${level}: ${message}${metaStr}`
  }),
)

const prodFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.json(),
)

export const logger = winston.createLogger({
  level,
  format: env.APP_ENV === "development" ? devFormat : prodFormat,
  transports: [new winston.transports.Console()],
})
