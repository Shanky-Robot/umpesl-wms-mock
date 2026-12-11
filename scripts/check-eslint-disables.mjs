#!/usr/bin/env node
/**
 * Fail on blanket `eslint-disable` comments (no rule list).
 *
 * A blanket disable switches off EVERY rule from that point — including
 * `@typescript-eslint/no-explicit-any` and the `cortex/no-any-escape-hatch`
 * rule that guards it — so ESLint itself cannot report it (the report would be
 * suppressed by the very comment it flags). This check runs after ESLint in
 * `pnpm lint`, and therefore in CI.
 *
 * Disables that name their rules are fine (and ESLint reports unused ones).
 */
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

const ROOTS = ["src", "integration-tests"]
const EXTENSIONS = [".ts", ".tsx", ".mts", ".cts"]
const SKIP_DIRS = new Set(["node_modules", ".medusa", "dist", "build"])

// `eslint-disable`, `-line` or `-next-line`, followed by nothing but the end
// of the comment, or by a `-- reason` with no rule list.
const BLANKET = /eslint-disable(?:-next-line|-line)?(?=\s|\*\/|$)\s*(?:--[^\n]*)?(?:\*\/|$)/

function* files(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      yield* files(path)
    } else if (EXTENSIONS.some((ext) => name.endsWith(ext))) {
      yield path
    }
  }
}

const offenders = []
for (const root of ROOTS) {
  for (const path of files(root)) {
    readFileSync(path, "utf8")
      .split(/\r?\n/)
      .forEach((line, index) => {
        if (BLANKET.test(line)) offenders.push(`${path}:${index + 1}: ${line.trim()}`)
      })
  }
}

if (offenders.length > 0) {
  console.error(
    "Blanket eslint-disable found — it also disables no-explicit-any. Name the rules you mean:\n" +
      offenders.map((o) => `  ${o}`).join("\n"),
  )
  process.exit(1)
}
console.log("check-eslint-disables: no blanket eslint-disable comments ✓")
