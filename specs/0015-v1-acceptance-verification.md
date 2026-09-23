# 0015 — v1 acceptance verification harness

**Status:** APPROVED · **Owner:** CTO / Principal Engineer · **Date:** 2026-09-23

## Goal

Turn spec 0001 §6 into a repeatable, truthful launch gate. The harness may use existing verified
database evidence but must never fabricate a successful external interaction.

## Command

`pnpm acceptance:v1`

The command first executes `pnpm rls-check` and then a read-only application acceptance script.

## Criteria

1. Three seeded tenants (Hotel, IT/MSP, Legal) exist and resolve distinct permission-aware menus from
   the same module registry.
2. Cross-tenant isolation passes the existing destructive-free RLS red-team check.
3. The ITSM reference tenant has tickets plus a successful reference Email→Ticket workflow run and
   the expected audited create/assign/respond/notify actions.
4. Copilot has verified grounded execution evidence **and** at least one audited Copilot action.
   Agent Builder evidence is not accepted as a substitute.
5. Adding Finance to an active-module set changes navigation from the same runtime configuration
   without a code fork or redeploy assumption.

## Result semantics

- Any missing hard requirement exits non-zero.
- External/provider evidence is reported as `PENDING`, never silently treated as pass.
- The script is read-only and never creates tenants, changes modules, invokes AI, or writes audit
  rows.
- A passing result is evidence for T-0806 only when all five criteria pass in the target environment.
