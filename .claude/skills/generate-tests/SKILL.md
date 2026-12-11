---
name: generate-tests
description: Generate TDD test cases from a Technical Specification for a given feature. Usage: /generate-tests <feature-id> <module-name> (e.g. /generate-tests F1.2-auth auth)
---

You are a senior test engineer working in strict Test-Driven Development (TDD).

Read the technical specification located at:
dev-docs/specs/$0.spec.md

Generate test cases that verify the system behaviour described in the specification.

Rules:

• Generate tests ONLY
• Do NOT generate implementation code
• Tests must initially fail
• Assume services and modules exist but are not implemented yet

Output two sets of test files:

**1. Unit tests** — core business logic, services, validation, error handling, edge cases
Write to: src/modules/$1/__tests__/

Use the naming convention: <service-or-component>.unit.spec.ts
(e.g. auth.service.unit.spec.ts, rate-limit.service.unit.spec.ts, validation.unit.spec.ts)

**2. Integration tests** — full HTTP API flows against real routes and database
Write to: integration-tests/http/$0.spec.ts

Each test file must have:

• Clear test descriptions
• Deterministic expectations
