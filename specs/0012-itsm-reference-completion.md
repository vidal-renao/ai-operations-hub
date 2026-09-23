# 0012 — ITSM Reference Module Completion

**Status:** IMPLEMENTED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-22
**Requirements:** FR-ITSM-01/02/03, v1 acceptance §6

## Goal

Close the remaining drift between the approved ITSM reference-module contract and the shipped
ticket-only UI without rewriting working M3/M5 functionality.

## Ticket contract

Keep the shipped field names `ticket_number/title/description` as the API/UI representation; they
are semantically equivalent to the earlier data-model draft's `code/subject/body`.

Extend `hub.itsm_ticket` with:

- `sla_due_at timestamptz null`;
- `sla_breached_at timestamptz null`;
- `client_id text null` (opaque external/CRM reference until a CRM-specific domain spec exists);
- `source text not null default 'portal'` with `portal|email|api|workflow`.

The shipped status `in_progress` remains canonical for compatibility; do not introduce a breaking
rename to the earlier draft word `pending`.

Create/edit screens expose SLA due date, source, client reference, assignee and asset where the user
has the existing edit/create permission.

## Assets

`hub.itsm_asset` is an approved ITSM entity and must no longer route to a placeholder. Extend it
with optional `client_id` and `attributes jsonb`. Provide tenant-scoped list/create/update
functionality under `itsm.asset.manage`, with audit entries.

## SLA escalation

A runner tick scans unresolved tickets whose `sla_due_at <= now()` and
`sla_breached_at is null`.

For each claimed breach, in one tenant transaction:

1. mark `sla_breached_at`;
2. ensure/get the tenant's system workflow **SLA Breach Escalation**;
3. enqueue one `workflow_run` with the ticket id/number/title/priority;
4. write an audit entry.

The system workflow is a real workflow graph: trigger → ticket-comment notification. It uses the
existing workflow engine and therefore inherits queue retries, logging, RLS and audit behavior.
The breach marker makes the enqueue idempotent.

## AI action

FR-ITSM-03 remains satisfied by the existing audited AI ticket-summary action. Any future
destructive operations require a separate action contract and are not invented here.

## Acceptance

- ticket SLA/source/client fields persist and are validated;
- Assets page is functional, not a scaffold;
- overdue unresolved ticket produces exactly one queued escalation run;
- workflow execution posts the escalation comment;
- cross-tenant RLS remains green;
- all mutations are audited;
- CI and production build pass.

## Implementation evidence

- Commit `551271e` implements the ticket fields, audited asset management and idempotent SLA workflow enqueue.
- Local verification: typecheck and lint green; 272 tests passed (1 skipped); Next.js production build green.
