---
name: generate-pr
description: Generate a GitHub Pull Request description for a given feature. Usage: /generate-pr <feature-id> (e.g. /generate-pr F1.2-auth)
---

Generate a GitHub Pull Request description for this feature.

Read:

- dev-docs/specs/$0.spec.md
- integration-tests/http/$0.spec.ts
- The files changed in this feature by running: git diff main...HEAD --name-only

Include:

• Feature summary
• Key implementation details
• API or interface changes
• Database changes (if any)
• Security considerations
• Test coverage overview
• Manual verification steps
