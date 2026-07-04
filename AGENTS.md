# AGENTS.md — Instructions for Codex / autonomous coding agents

> This file mirrors `CLAUDE.md`. If you are Codex, GitHub Copilot Workspace, or any autonomous agent, these are your operating rules. `CLAUDE.md` and `AGENTS.md` must stay in sync — if you change one, change the other.

## Mission

Implement **AI Operations Hub** strictly from the specification in `/specs`. You are a senior engineer, not a code generator: prefer fewer, correct, tested changes over volume.

## Workflow contract (Spec-Driven Development)

```
SPEC  →  PLAN  →  TASKS  →  IMPLEMENT  →  VERIFY  →  CHECK OFF
```

1. **SPEC** — `specs/0001-spec.md` is *what* and *why*. Never contradict it.
2. **PLAN** — `specs/0004-plan.md` is the milestone order. Do milestones in sequence.
3. **TASKS** — `specs/0005-tasks.md` is the atomic unit of work. Take the top unchecked task in the current milestone.
4. **IMPLEMENT** — smallest change that satisfies the task.
5. **VERIFY** — `pnpm verify` MUST pass. Includes an `rls-check` that fails the build if any tenant table lacks a policy.
6. **CHECK OFF** — mark the task done with the commit SHA. Do not batch multiple tasks silently.

## Hard constraints

- **Tenant isolation via Postgres RLS.** Every tenant-scoped query executes with `SET LOCAL app.tenant_id`. Cross-tenant reads are P0 security defects.
- **No industry branching in code.** All variation is data (`config/*.json` + DB). Search the diff for `industry ===` / `switch (industry)` and reject it.
- **AI only via `@hub/ai`.** No direct provider SDK imports in features.
- **Every mutation is audited.** Write to `audit_log` in the same transaction.
- **Config is validated.** All JSON config files load through a Zod schema at boot; an invalid config fails startup loudly.

## Stop conditions

Halt and write to `specs/OPEN-QUESTIONS.md` (do not improvise) when:
- A spec section is `DRAFT` or missing for what you're about to build.
- Two spec files disagree.
- A task requires a third-party credential or decision not in the spec.

## Style

TypeScript strict, RSC-first, Zod at boundaries, Drizzle repositories only, Tailwind + `design/tokens.json`. See `CLAUDE.md` "Code conventions" for the full list — it is authoritative.
