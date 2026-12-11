// @ts-check
import tseslint from "typescript-eslint"
import react from "eslint-plugin-react"
import reactHooks from "eslint-plugin-react-hooks"

/**
 * Local rule: `any` is banned in this codebase, and so is switching that ban
 * off. Reports any comment that disables `@typescript-eslint/no-explicit-any`.
 * (Blanket `eslint-disable` comments with no rule list are rejected by
 * scripts/check-eslint-disables.mjs, which `pnpm lint` runs after ESLint.)
 * Use a real type, inference, a generic, or `unknown` instead.
 */
const cortexPlugin = {
  rules: {
    "no-any-escape-hatch": {
      meta: {
        type: "problem",
        docs: { description: "Disallow disabling no-explicit-any" },
        messages: {
          disabled:
            "Do not disable @typescript-eslint/no-explicit-any — use a real type, inference, a generic, or `unknown`.",
        },
        schema: [],
      },
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              const text = comment.value.trim()
              const match = text.match(/^eslint-disable(?:-next-line|-line)?(?=\s|$)(.*)$/s)
              if (!match) continue
              const rules = match[1].split("--")[0].trim()
              // Blanket disables (no rule list) are caught by
              // scripts/check-eslint-disables.mjs: they would suppress this
              // very report, so ESLint cannot flag them itself.
              if (/no-explicit-any/.test(rules)) {
                context.report({ loc: comment.loc, messageId: "disabled" })
              }
            }
          },
        }
      },
    },
  },
}

export default tseslint.config(
  // Global ignores
  {
    ignores: [
      "node_modules/**",
      ".medusa/**",
      ".yalc/**",
      ".cache/**",
      "dist/**",
      "build/**",
      "coverage/**",
    ],
  },

  // Base TypeScript rules for all source files
  {
    files: ["src/**/*.{ts,tsx}", "integration-tests/**/*.ts"],
    extends: [
      tseslint.configs.recommended,
    ],
    plugins: { cortex: cortexPlugin },
    linterOptions: {
      // A disable comment with nothing to disable is dead weight — fail on it.
      reportUnusedDisableDirectives: "error",
    },
    rules: {
      // `any` is banned (project rule; reviewers reject it). Use a real type,
      // inference, a generic, or `unknown`.
      "@typescript-eslint/no-explicit-any": "error",
      // …and the ban cannot be switched off with a comment.
      "cortex/no-any-escape-hatch": "error",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // MedusaJS uses require() in some patterns — allow it
      "@typescript-eslint/no-require-imports": "off",
      // Medusa workflows often use async steps without await inside
      "@typescript-eslint/require-await": "off",
    },
  },

  // React-specific rules for the admin UI
  {
    files: ["src/admin/**/*.{ts,tsx}"],
    plugins: {
      react,
      "react-hooks": reactHooks,
    },
    settings: {
      react: {
        version: "detect",
      },
    },
    rules: {
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      // Next-gen React (17+) doesn't need React in scope for JSX
      "react/react-in-jsx-scope": "off",
      // Prop-types are replaced by TypeScript
      "react/prop-types": "off",
      // eslint-plugin-react-hooks 7.x added these opinionated rules that the
      // pre-existing admin UI predates (cascading-render / refs-in-render
      // patterns). Keep them as warnings so CI isn't blocked on legacy debt
      // while the violations stay visible. TODO: address in a dedicated admin
      // UI cleanup PR, then promote back to "error".
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
    },
  },
)
