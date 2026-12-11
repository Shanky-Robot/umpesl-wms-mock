# AI-Assisted Coding Workflow

This project uses a structured AI-assisted pipeline for feature development: **FRD → PRD → Spec → Tests → Code → PR**.

Each step is a Claude Code skill invoked with a feature ID (e.g. `F1.2-auth`).

---

## Pipeline

### Step 1 — Generate PRD

```bash
/generate-prd F1.2-auth
```

Reads `dev-docs/frd/<feature-id>.frd.md` and produces `dev-docs/prd/<feature-id>.prd.md`.

> **Review** `dev-docs/prd/<feature-id>.prd.md` before continuing.

---

### Step 2 — Generate Technical Specification

```bash
/generate-spec F1.2-auth
```

Reads `dev-docs/prd/<feature-id>.prd.md` and produces `dev-docs/specs/<feature-id>.spec.md`.

> **Stop here.** Review `dev-docs/specs/<feature-id>.spec.md` carefully — confirm the architecture is correct and the net-new scope table makes sense before proceeding. This is the step most likely to produce incorrect designs if the framework audit is skipped.

---

### Step 3 — Generate Tests

```bash
/generate-tests F1.2-auth auth
```

Reads `dev-docs/specs/<feature-id>.spec.md` and produces two sets of test files:
- Unit tests → `src/modules/<module>/__tests__/`
- Integration tests → `integration-tests/http/<feature-id>.spec.ts`

> **Review** the generated tests — confirm they cover all acceptance criteria from the spec.

---

### Step 3b — Review Spec Gaps

```bash
/review-spec-gaps F1.2-auth auth
```

Reads the spec and both test files together, then lists ambiguities, missing coverage, contradictions, and untestable requirements.

> **Resolve all findings before proceeding.** This step does not modify any files — it produces a report only. Fix issues in the spec or tests manually, then continue.

---

### Step 4 — Generate Implementation

```bash
/generate-implementation F1.2-auth auth
```

Reads the spec and both test locations, then writes the minimum production code required to make the tests pass.

> Run tests to confirm they pass:
> ```bash
> pnpm exec jest src/modules/auth/__tests__
> pnpm exec jest integration-tests/http/F1.2-auth.spec.ts
> ```

---

### Step 5 — Generate PR Description

```bash
/generate-pr F1.2-auth
```

Reads the spec, tests, and `git diff main...HEAD` to produce a GitHub Pull Request description.

---

## Input / Output Summary

| Step | Skill | Input | Output |
|------|-------|-------|--------|
| 1 | `/generate-prd` | `dev-docs/frd/<id>.frd.md` | `dev-docs/prd/<id>.prd.md` |
| 2 | `/generate-spec` | `dev-docs/prd/<id>.prd.md` | `dev-docs/specs/<id>.spec.md` |
| 3 | `/generate-tests` | `dev-docs/specs/<id>.spec.md` | `src/modules/<module>/__tests__/` + `integration-tests/http/<id>.spec.ts` |
| 3b | `/review-spec-gaps` | spec + tests | report only (no files written) |
| 4 | `/generate-implementation` | spec + tests | `src/` |
| 5 | `/generate-pr` | spec + tests + git diff | PR description |

---

## Adding a New Feature

1. Create the FRD at `dev-docs/frd/<feature-id>.frd.md` — this is the only manual input.
2. Run the pipeline steps in order, reviewing at each gate.
3. Skill definitions live in `.claude/skills/` if you need to modify prompt behavior.
