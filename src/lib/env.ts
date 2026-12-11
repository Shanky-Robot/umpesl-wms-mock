/**
 * env.ts — Startup environment validation
 *
 * Validates process.env at boot time and exports a fully-typed `env` object.
 * Crashes immediately with a clear error list if required variables are missing
 * or invalid, instead of failing silently deep inside a module.
 *
 * ── How to add variables ─────────────────────────────────────────────────────
 *
 *  TIER 1 — Always required, no safe default
 *    Add to `coreSchema` below. Use only for vars whose absence makes the app
 *    completely unable to start (DB URL, CORS origins, etc.). Keep this short.
 *
 *  TIER 2 — Optional or module-specific
 *    Add to `optionalSchema` below with a `.default()` or `.optional()`.
 *    Module-specific vars that are only required when a feature is active
 *    belong in the `conditionalChecks` superRefine block instead.
 *
 *  CONDITIONAL — Required only when a specific provider/feature is enabled
 *    Add a block inside `conditionalChecks`. Pattern:
 *      if (data.STORAGE_PROVIDER === "my-provider") {
 *        requireVar(ctx, data, "MY_PROVIDER_KEY")
 *      }
 *
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { z } from "zod"

import {
  evaluateSecretStrength,
  isProtectedEnvironment,
} from "./env-secret-guard"

// ── Helpers ───────────────────────────────────────────────────────────────────

const boolStr = z
  .string()
  .transform((v) => v === "true")
  .default("false")

function requireVar(
  ctx: z.RefinementCtx,
  data: Record<string, unknown>,
  key: string,
  reason?: string
) {
  if (!data[key]) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [key],
      message: reason
        ? `required when ${reason}`
        : "required but not set",
    })
  }
}

/**
 * Strong-secret guard: adds a boot-blocking Zod issue when `key`'s value fails
 * {@link evaluateSecretStrength}. A missing value / built-in default absence is
 * left to the schema field itself. Only invoked for protected environments, so
 * dev is unaffected.
 */
function requireStrongSecret(
  ctx: z.RefinementCtx,
  data: Record<string, unknown>,
  key: string,
  envReason: string
) {
  const value = data[key]
  if (typeof value !== "string" || value.length === 0) {
    return
  }
  const problem = evaluateSecretStrength(value)
  if (problem) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [key],
      message: `${problem} (in ${envReason})`,
    })
  }
}

// ── TIER 1: Always required ───────────────────────────────────────────────────
// The app cannot start without these. No defaults, no exceptions.

const coreSchema = z.object({
  DATABASE_URL: z.string().min(1),
  STORE_CORS:   z.string().min(1),
  ADMIN_CORS:   z.string().min(1),
  AUTH_CORS:    z.string().min(1),
})

// ── TIER 2: Optional with safe defaults ──────────────────────────────────────
// Modules read these. Absence degrades a feature, not the whole app.
// When adding a new module, add its optional vars here with a sensible default.

const optionalSchema = z.object({
  NODE_ENV:      z.enum(["development", "production", "test"]).default("development"),
  APP_ENV:       z.enum(["development", "staging", "production"]).default("development"),

  // Auth secrets — defaults are safe for local dev only (see conditional checks)
  JWT_SECRET:    z.string().default("supersecret"),
  COOKIE_SECRET: z.string().default("supersecret"),
  COOKIE_SECURE: boolStr,

  // Auth token TTLs & rate limiting
  ACCESS_TOKEN_TTL:           z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS:     z.coerce.number().int().min(1).default(7),
  LOGIN_RATE_LIMIT:           z.coerce.number().int().min(1).default(5),
  LOGIN_RATE_WINDOW_SECONDS:  z.coerce.number().int().min(1).default(60),

  // Better-auth plugin config (A.6). magic-link expiry (must match the A.3
  // Novu template copy) + the authenticator-app TOTP issuer label.
  MAGIC_LINK_TTL_SECONDS:  z.coerce.number().int().min(60).default(300),
  // Must stay a single word: better-auth emits the issuer twice in the otpauth
  // URI — percent-encoded in the label (`Cortex%20Admin`) but form-encoded in
  // the query (`issuer=Cortex+Admin`). A space therefore reads as two different
  // issuers to a spec-strict authenticator app, which registers a duplicate
  // entry for a single QR scan (and leaves the user unsure which code is live).
  TWO_FACTOR_ISSUER:       z.string().default("Cortex"),

  // Redis — full URL takes priority; individual vars used as fallback
  REDIS_URL:      z.string().default("redis://localhost:6379"),
  REDIS_HOST:     z.string().default("localhost"),
  REDIS_PORT:     z.coerce.number().int().default(6379),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_DB:       z.coerce.number().int().default(0),

  // Cerbos
  CERBOS_ENDPOINT:      z.string().default("http://localhost:3592"),
  CERBOS_ADMIN_USER:    z.string().optional(),
  CERBOS_ADMIN_PASSWORD: z.string().optional(),
  FIELD_PERM_CACHE_TTL: z.coerce.number().int().default(300),

  // Email
  SMTP_HOST:      z.string().optional(),
  SMTP_PORT:      z.coerce.number().int().default(587),
  SMTP_SECURE:    boolStr,
  SMTP_USER:      z.string().optional(),
  SMTP_PASS:      z.string().optional(),
  EMAIL_FROM:     z.string().default("noreply@example.com"),
  EMAIL_FROM_NAME: z.string().default("Cortex"),
  ADMIN_URL:      z.string().default("http://localhost:9000/app"),

  // Social auth (OAuth) — each provider is enabled only when BOTH its client
  // id and secret are set to a real value (see medusa-config.ts; placeholder
  // values like "..." are treated as unset). Google and GitHub are better-auth
  // built-ins; Zoho is wired through the genericOAuth plugin, and ZOHO_REGION
  // selects the data centre domain (accounts.zoho.<region>, default "com").
  GOOGLE_CLIENT_ID:      z.string().optional(),
  GOOGLE_CLIENT_SECRET:  z.string().optional(),
  GITHUB_CLIENT_ID:      z.string().optional(),
  GITHUB_CLIENT_SECRET:  z.string().optional(),
  ZOHO_CLIENT_ID:        z.string().optional(),
  ZOHO_CLIENT_SECRET:    z.string().optional(),
  ZOHO_REGION:           z.string().optional(),

  // Storage
  STORAGE_PROVIDER:       z.enum(["local", "s3", "r2", "seaweedfs", "azure"]).default("local"),
  STORAGE_BUCKET:         z.string().default("mo-documents"),
  STORAGE_LOCAL_PATH:     z.string().default("./storage-data"),
  STORAGE_LOCAL_BASE_URL: z.string().default("http://localhost:9000/storage"),

  // AWS S3
  AWS_REGION:            z.string().default("us-east-1"),
  AWS_ACCESS_KEY_ID:     z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),

  // Cloudflare R2
  R2_ACCOUNT_ID:        z.string().optional(),
  R2_ACCESS_KEY_ID:     z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_PUBLIC_URL:        z.string().optional(),

  // Azure Blob Storage
  AZURE_STORAGE_ACCOUNT:   z.string().optional(),
  AZURE_STORAGE_KEY:       z.string().optional(),
  AZURE_STORAGE_CONTAINER: z.string().optional(),
  AZURE_STORAGE_CDN_URL:   z.string().optional(),

  // SeaweedFS
  SEAWEEDFS_ENDPOINT:   z.string().default("http://localhost:8333"),
  SEAWEEDFS_REGION:     z.string().default("us-east-1"),
  SEAWEEDFS_ACCESS_KEY: z.string().optional(),
  SEAWEEDFS_SECRET_KEY: z.string().optional(),

  // Event Store & Outbox
  OUTBOX_BATCH_SIZE:             z.coerce.number().int().default(50),
  OUTBOX_MAX_RETRIES:            z.coerce.number().int().default(10),
  OUTBOX_CLEANUP_RETENTION_DAYS: z.coerce.number().int().default(7),
  OUTBOX_BULL_CONCURRENCY:       z.coerce.number().int().default(5),
  EVENT_PAYLOAD_MAX_SIZE_KB:     z.coerce.number().int().default(512),

  // Document Vault (F3.1)
  MAX_UPLOAD_SIZE_MB:                z.coerce.number().int().min(1).default(100),
  DMS_EXPIRY_SCAN_CRON:              z.string().default("0 8 * * *"),
  DMS_EXPIRY_NOTIFICATION_TTL_HOURS: z.coerce.number().int().default(24),

  // Document processing
  OCR_ENABLED:        boolStr,
  OCR_LANGUAGE:       z.string().default("eng"),
  AI_SUMMARY_ENABLED: boolStr,
  ANTHROPIC_API_KEY:  z.string().optional(),

  // Nerve — headless AI agent/document service (@cortex/nerve)
  NERVE_URL:     z.string().default("http://localhost:4111"),
  NERVE_API_KEY: z.string().optional(),

  // Notifications (Novu)
  NOTIFICATIONS_ENABLED: boolStr,
  NOVU_API_URL:    z.string().default("http://localhost:3000"),
  NOVU_SECRET_KEY: z.string().optional(),
  NOVU_APP_ID:     z.string().optional(),
  NOVU_WS_URL:     z.string().default("http://localhost:3002"),
})

// ── Conditional checks ────────────────────────────────────────────────────────
// Require vars only when a specific provider or feature is active.
// Add new blocks here instead of promoting vars to coreSchema.

function conditionalChecks(
  data: z.infer<typeof coreSchema> & z.infer<typeof optionalSchema>,
  ctx: z.RefinementCtx
) {
  // D.6 — strong-secret hardening. Weak secrets are a security issue, not a
  // warning. Trip on ANY protected environment, not just NODE_ENV=production:
  // a deploy that sets APP_ENV=staging/production but leaves NODE_ENV at its
  // "development" default would otherwise silently accept the "supersecret"
  // default (the D.1 audit gap). JWT_SECRET signs BOTH the Medusa JWT and the
  // better-auth session cookies (there is no separate BETTER_AUTH_SECRET), so
  // guarding it covers the auth secret too; COOKIE_SECRET guards the session
  // store. See the deploy checklist for the strong-secret requirement.
  if (isProtectedEnvironment(data.NODE_ENV, data.APP_ENV)) {
    const envReason =
      data.NODE_ENV === "production"
        ? "production (NODE_ENV=production)"
        : `a protected environment (APP_ENV=${data.APP_ENV})`
    requireStrongSecret(ctx, data as Record<string, unknown>, "JWT_SECRET", envReason)
    requireStrongSecret(ctx, data as Record<string, unknown>, "COOKIE_SECRET", envReason)
  }

  // Storage providers
  if (data.STORAGE_PROVIDER === "r2") {
    requireVar(ctx, data as Record<string, unknown>, "R2_ACCOUNT_ID",   "STORAGE_PROVIDER=r2")
    requireVar(ctx, data as Record<string, unknown>, "R2_ACCESS_KEY_ID", "STORAGE_PROVIDER=r2")
    requireVar(ctx, data as Record<string, unknown>, "R2_SECRET_ACCESS_KEY", "STORAGE_PROVIDER=r2")
  }

  if (data.STORAGE_PROVIDER === "s3") {
    requireVar(ctx, data as Record<string, unknown>, "AWS_ACCESS_KEY_ID",     "STORAGE_PROVIDER=s3")
    requireVar(ctx, data as Record<string, unknown>, "AWS_SECRET_ACCESS_KEY", "STORAGE_PROVIDER=s3")
  }

  if (data.STORAGE_PROVIDER === "azure") {
    requireVar(ctx, data as Record<string, unknown>, "AZURE_STORAGE_ACCOUNT", "STORAGE_PROVIDER=azure")
    requireVar(ctx, data as Record<string, unknown>, "AZURE_STORAGE_KEY",    "STORAGE_PROVIDER=azure")
  }

  if (data.STORAGE_PROVIDER === "seaweedfs") {
    requireVar(ctx, data as Record<string, unknown>, "SEAWEEDFS_ACCESS_KEY", "STORAGE_PROVIDER=seaweedfs")
    requireVar(ctx, data as Record<string, unknown>, "SEAWEEDFS_SECRET_KEY", "STORAGE_PROVIDER=seaweedfs")
  }

  // AI summarisation
  if (data.AI_SUMMARY_ENABLED) {
    requireVar(ctx, data as Record<string, unknown>, "ANTHROPIC_API_KEY", "AI_SUMMARY_ENABLED=true")
  }

  // Notifications: Novu must be configured when notifications are enabled
  if (data.NOTIFICATIONS_ENABLED) {
    requireVar(ctx, data as Record<string, unknown>, "NOVU_SECRET_KEY", "NOTIFICATIONS_ENABLED=true")
    requireVar(ctx, data as Record<string, unknown>, "NOVU_APP_ID",     "NOTIFICATIONS_ENABLED=true")
  }
}

// ── Validate and export ───────────────────────────────────────────────────────

/** Full env schema (core + optional + conditional checks). Exported for tests. */
export const fullSchema = coreSchema
  .merge(optionalSchema)
  .superRefine(conditionalChecks)

function validateEnv() {
  const result = fullSchema.safeParse(process.env)

  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  ${String(issue.path[0]).padEnd(28)} ${issue.message}`
    )
    console.error(
      `\n[env] Startup validation failed — fix the following:\n\n${lines.join("\n")}\n`
    )
    process.exit(1)
  }

  return result.data
}

export const env = validateEnv()
export type Env = typeof env
