import { env } from "../env"

/** Parse ACCESS_TOKEN_TTL (e.g. "15m", "900s", "1h") to seconds; default 900. */
export function accessTokenTtlSeconds(): number {
  const raw = (env.ACCESS_TOKEN_TTL ?? "15m").trim()
  const match = raw.match(/^(\d+)\s*([smhd])?$/i)
  if (!match) return 900
  const value = parseInt(match[1], 10)
  const unit: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 }
  return value * (unit[(match[2] ?? "s").toLowerCase()] ?? 1)
}
