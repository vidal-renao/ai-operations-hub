# 0020 — Tenant AI kill switch enforcement

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Make `organization_settings.ai_enabled` a real tenant-level control rather than a cosmetic setting.

## Contract

When no settings row exists, AI remains enabled for backward-compatible onboarding/default tenants.
When `ai_enabled=false`, provider-consuming execution is denied before any AI provider call:

- Copilot streaming requests;
- Agent test/execution;
- Workflow AI nodes;
- Document processing that requires extraction/embedding.

Configuration/read-only surfaces may remain visible so administrators can inspect state and re-enable
AI. Non-AI workflow actions continue to run.

## Acceptance

- No blocked path invokes `@hub/ai` or writes an AI cost row.
- Copilot returns a non-success response with a stable `ai_disabled` code.
- Agent execution returns a precondition failure.
- Workflow/document executions fail visibly and enter the existing retry/error lifecycle.
- Tenant isolation remains enforced through `withTenant()`.
- `pnpm verify` + production build stay green.
