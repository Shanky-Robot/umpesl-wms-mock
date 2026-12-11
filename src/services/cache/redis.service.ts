import Redis from "ioredis"

class RedisService {
  private client: Redis
  private isConnected: boolean = false

  constructor() {
    const redisUrl = process.env.REDIS_URL || "redis://localhost:6379"
    // Parse REDIS_URL or fall back to individual env vars
    const parsed = this.parseRedisUrl(redisUrl)

    this.client = new Redis({
      host: parsed.host || process.env.REDIS_HOST || "localhost",
      port: parsed.port || parseInt(process.env.REDIS_PORT || "6379"),
      password: parsed.password || process.env.REDIS_PASSWORD,
      db: parsed.db || parseInt(process.env.REDIS_DB || "0"),
      keyPrefix: "mo:",
      retryStrategy: (times) => {
        if (times > 3) {
          console.error("[Redis] Max retries reached, giving up")
          return null
        }
        return Math.min(times * 200, 2000)
      },
    })

    this.client.on("connect", () => {
      this.isConnected = true
      console.log("[Redis] Connected")
    })

    this.client.on("error", (err) => {
      console.error("[Redis] Error:", err.message)
      this.isConnected = false
    })
  }

  private parseRedisUrl(url: string): {
    host?: string
    port?: number
    password?: string
    db?: number
  } {
    try {
      // Handle http:// prefix (common misconfiguration) by converting to redis://
      const normalizedUrl = url.replace(/^http:\/\//, "redis://")
      const parsed = new URL(normalizedUrl)
      return {
        host: parsed.hostname || undefined,
        port: parsed.port ? parseInt(parsed.port) : undefined,
        password: parsed.password || undefined,
        db: parsed.pathname
          ? parseInt(parsed.pathname.replace("/", "")) || undefined
          : undefined,
      }
    } catch {
      return {}
    }
  }

  // ============================================
  // Basic Operations
  // ============================================

  async get<T>(key: string): Promise<T | null> {
    if (!this.isConnected) return null

    try {
      const value = await this.client.get(key)
      return value ? JSON.parse(value) : null
    } catch (error) {
      console.error(`[Redis] Get error for ${key}:`, error)
      return null
    }
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<boolean> {
    if (!this.isConnected) return false

    try {
      const serialized = JSON.stringify(value)
      if (ttlSeconds) {
        await this.client.setex(key, ttlSeconds, serialized)
      } else {
        await this.client.set(key, serialized)
      }
      return true
    } catch (error) {
      console.error(`[Redis] Set error for ${key}:`, error)
      return false
    }
  }

  async delete(key: string): Promise<boolean> {
    if (!this.isConnected) return false

    try {
      await this.client.del(key)
      return true
    } catch (error) {
      console.error(`[Redis] Delete error for ${key}:`, error)
      return false
    }
  }

  async deletePattern(pattern: string): Promise<number> {
    if (!this.isConnected) return 0

    try {
      const keys = await this.client.keys(`mo:${pattern}`)
      if (keys.length === 0) return 0

      // Remove prefix for deletion since ioredis adds it automatically
      const keysWithoutPrefix = keys.map((k) => k.replace(/^mo:/, ""))
      const deleted = await this.client.del(...keysWithoutPrefix)

      console.log(`[Redis] Deleted ${deleted} keys matching ${pattern}`)
      return deleted
    } catch (error) {
      console.error(`[Redis] Delete pattern error for ${pattern}:`, error)
      return 0
    }
  }

  // ============================================
  // Field Permission Specific Methods
  // ============================================

  private getFieldPermsCacheKey(userId: string, module: string): string {
    return `field_perms:${userId}:${module}`
  }

  async getFieldPermissions(
    userId: string,
    module: string,
  ): Promise<Record<string, string> | null> {
    const key = this.getFieldPermsCacheKey(userId, module)
    return this.get<Record<string, string>>(key)
  }

  async setFieldPermissions(
    userId: string,
    module: string,
    permissions: Record<string, string>,
    ttlSeconds: number = 300, // 5 minutes default
  ): Promise<boolean> {
    const key = this.getFieldPermsCacheKey(userId, module)
    return this.set(key, permissions, ttlSeconds)
  }

  async invalidateUserFieldPerms(userId: string): Promise<number> {
    return this.deletePattern(`field_perms:${userId}:*`)
  }

  async invalidateModuleFieldPerms(module: string): Promise<number> {
    return this.deletePattern(`field_perms:*:${module}`)
  }

  async invalidateAllFieldPerms(): Promise<number> {
    return this.deletePattern("field_perms:*")
  }

  // ============================================
  // Health Check
  // ============================================

  async ping(): Promise<boolean> {
    try {
      const result = await this.client.ping()
      return result === "PONG"
    } catch {
      return false
    }
  }

  isReady(): boolean {
    return this.isConnected
  }

  getClient(): Redis {
    return this.client
  }
}

export const redisService = new RedisService()
export default RedisService
