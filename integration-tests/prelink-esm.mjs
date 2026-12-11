/**
 * Pre-link the ESM-only auth packages before an HTTP integration suite boots
 * the app (setupFilesAfterEnv, integration:http only).
 *
 * Under `--experimental-vm-modules`, Jest fails with
 *   "request for './errors.js' is from a module not been linked"
 * when two dynamic `import()`s start linking the same ESM graph at the same
 * time. The @cortex/better-auth plugin loads better-auth (and zod through it)
 * from several independent `import()` sites during boot, so every suite was
 * reported as failed even when its tests passed. Importing the graph once,
 * sequentially, up front means the later concurrent imports hit Jest's module
 * registry instead of racing to link it.
 *
 * This file is native ESM (`.mjs`, not transformed by SWC) so these are real
 * ESM imports resolved through the packages' `import` export conditions —
 * a transformed `import()` would become `require()` and load the CommonJS
 * builds instead, leaving the ESM graph unlinked.
 */
import { beforeAll } from "@jest/globals"

const SPECIFIERS = [
  "zod",
  "better-auth",
  "better-auth/api",
  "better-auth/node",
  "better-auth/plugins",
  "better-auth/plugins/organization",
  "better-auth/plugins/generic-oauth",
  "@better-auth/core",
  "@better-auth/passkey",
]

beforeAll(async () => {
  for (const specifier of SPECIFIERS) {
    try {
      await import(specifier)
    } catch {
      // Best-effort: a package that cannot load here fails the same way at
      // boot, where the plugin already handles it.
    }
  }
}, 120 * 1000)
