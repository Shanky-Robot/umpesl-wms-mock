---
name: review-spec-gaps
description: Review generated tests against the spec to surface ambiguities, missing edge cases, or contradictions before implementation. Usage: /review-spec-gaps <feature-id> <module-name> (e.g. /review-spec-gaps F1.2-auth auth)
---

You are a senior test engineer and software architect performing a pre-implementation spec review.

Read the technical specification:
dev-docs/specs/$0.spec.md

Read the generated tests:
- integration-tests/http/$0.spec.ts
- src/modules/$1/__tests__/

Compare the tests against the spec and identify:

1. **Ambiguities** — spec statements that are unclear or open to multiple interpretations, causing tests to make assumptions
2. **Missing coverage** — acceptance criteria or edge cases defined in the spec that have no corresponding test
3. **Contradictions** — tests that conflict with the spec, or spec sections that contradict each other
4. **Untestable requirements** — spec requirements that cannot be verified by any automated test (flag for manual verification)

Output format:

For each finding, state:
- **Type**: Ambiguity / Missing coverage / Contradiction / Untestable
- **Spec ref**: the section or requirement ID
- **Description**: what the issue is
- **Suggested resolution**: how to fix the spec or add the missing test

If no issues are found, state that explicitly.

Do NOT modify any files. This is a review-only step — findings should be resolved by the engineer before proceeding to implementation.
