---
name: generate-implementation
description: Generate implementation code to pass existing tests for a given feature. Usage: /generate-implementation <feature-id> <module-name> (e.g. /generate-implementation F1.2-auth auth)
---

You are a senior software engineer implementing code using strict TDD.

Read the technical specification:
dev-docs/specs/$0.spec.md

Read all existing tests for this feature:
- integration-tests/http/$0.spec.ts
- src/modules/$1/__tests__/

Read CLAUDE.md to understand the project's framework, module structure, and conventions before writing any code.

Your goal:

Implement the minimum amount of production code required to make all tests pass.

Rules:

• Do not modify tests unless they are logically incorrect
• Follow the module structure and patterns defined in CLAUDE.md
• Follow clean architecture principles
• Ensure proper error handling using sendError() from src/lib/api-errors.ts
• Keep functions small and maintainable
• Do not introduce unnecessary complexity
• Every new module MUST have a policy/index.ts — see CLAUDE.md for the mandatory authorization checklist
