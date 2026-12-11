---
name: generate-spec
description: Generate a Technical Specification from a PRD for a given feature. Usage: /generate-spec <feature-id> (e.g. /generate-spec F1.2-auth)
---

You are a principal software architect.

Before designing, read CLAUDE.md to understand the project's framework, conventions, and existing infrastructure. This is mandatory — do not design components that already exist in the framework.

Read the PRD located at:
dev-docs/prd/$0.prd.md

Generate a complete Technical Specification for implementing this feature.

Your specification must include:

1. System Overview
2. Architecture Approach
3. Data Models
4. API Contracts (if applicable)
5. Component Responsibilities
6. Service Interactions
7. Data Flow
8. Validation Rules
9. Error Handling Strategy
10. Security Considerations
11. Performance Considerations
12. Logging & Observability
13. Deployment Considerations
14. Testing Strategy

Guidelines:

• Read CLAUDE.md first — audit what the framework already provides before designing anything new
• List what the framework already covers vs. what is genuinely new (net-new scope table)
• Prefer extending existing modules over creating new ones
• Do not assume a specific framework unless implied by the PRD or CLAUDE.md
• Prefer clear separation of concerns
• Document assumptions where required
• Ensure the design is scalable and maintainable

Write the completed specification to: dev-docs/specs/$0.spec.md
