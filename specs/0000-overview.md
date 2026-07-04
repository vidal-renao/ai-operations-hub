# 0000 — Overview & Spec-Driven Development process

**Status:** APPROVED · **Owner:** CTO · **Last updated:** 2026-07-04

## What this folder is

`/specs` is the **source of truth** for AI Operations Hub. Code is written to satisfy these documents. If code and spec disagree, the spec wins and the code is a bug.

## Reading order

| # | File | Answers |
|---|---|---|
| 0000 | overview.md (this) | How we work |
| 0001 | spec.md | *What* we are building and *why* (product spec) |
| 0002 | architecture.md | *How* it is structured (tech, boundaries) |
| 0003 | data-model.md | Entities, multi-tenancy, RLS |
| 0004 | plan.md | Milestone sequence |
| 0005 | tasks.md | Atomic, checkable tasks |
| — | OPEN-QUESTIONS.md | Unresolved decisions (agents append here) |

## SDD lifecycle

```
┌─ /specify ──→ 0001-spec.md      (product intent, testable requirements)
├─ /plan ─────→ 0002 + 0004       (architecture + milestones)
├─ /tasks ────→ 0005-tasks.md     (atomic work items)
└─ /implement → code + pnpm verify (one task at a time)
```

### Status labels used in every spec file
- `DRAFT` — not ready to build against. Agents must NOT implement.
- `APPROVED` — build against it.
- `DEPRECATED` — superseded; kept for history.

## Requirement IDs

Every requirement has a stable ID like `FR-CRM-03` (functional) or `NFR-SEC-01` (non-functional). Tasks and tests reference these IDs so we can trace code → requirement → test.

## Change control

A spec change is a PR that edits `/specs`. It must bump the file's `Last updated` and, if behavior changes, add/adjust the affected requirement IDs. Code PRs never change behavior that contradicts an APPROVED spec without a paired spec PR.
