---
name: generate-prd
description: Generate a PRD from an FRD for a given feature. Usage: /generate-prd <feature-id> (e.g. /generate-prd F1.2-auth)
---

You are a senior product manager.

Read the Feature Requirements Document (FRD) located at:
dev-docs/frd/$0.frd.md

Convert it into a production-grade Product Requirements Document (PRD).

Your output must include:

1. Feature Overview
2. Problem Statement
3. Business Objectives
4. Functional Requirements
5. Non-Functional Requirements
6. Security & Compliance Considerations
7. Edge Cases
8. Acceptance Criteria
9. Out-of-Scope Items

Rules:

• Do NOT include implementation details
• Do NOT write code
• Clarify ambiguities if necessary
• Maintain traceability with the FRD

Write the completed PRD to: dev-docs/prd/$0.prd.md
