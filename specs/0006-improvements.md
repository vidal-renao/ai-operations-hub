# 0006 — Audit-driven improvement wave

**Status:** APPROVED · **Owner:** CTO · **Last updated:** 2026-07-07

> Source: the 2026-07-07 full app audit (HEAD `2de8c28`). The platform (multi-tenant,
> RLS, dynamic menu, AI, workflows, security gate) is production-grade, but only **1 of 15
> service sectors (ITSM) has real pages**, the dashboard is an M2-era stub, several nav
> entries 404, and some contract docs drifted from the shipped architecture (ADR-001 pivot).
> This spec is the contract for closing those gaps, ordered **most-critical-first**.

## Principles for this wave

1. **Truth before features.** Docs and config are part of the product — a stale README or an
   incomplete RBAC catalog is a defect. Fix the contract, then build on it.
2. **No dead ends.** Every nav entry a tenant can see must resolve to a real screen (even an
   honest "coming soon"), never a 404.
3. **Use the data we already have.** The dashboard, audit UI, and analytics read from tables
   that are already populated (`itsm_ticket`, `ai_cost_ledger`, `workflow_run`, `audit_log`).
4. **One visual system.** A deliberate design direction (ADR-003) applied consistently, not
   per-page improvisation.
5. **SDD throughout.** Each improvement is a task in `0005-tasks.md` with a requirement ID here
   and a commit SHA. Architecture changes are ADRs.

## Requirements

### Context & documentation accuracy (P1 — most critical)
- **FR-IMP-01** `README.md`, `specs/0002-architecture.md`, and `specs/0004-plan.md` describe the
  **shipped** architecture: Postgres queue + `pg_cron` (not BullMQ/Redis/Railway), Vercel +
  Supabase (not Docker/Terraform/AWS ECS), demo-mode access gate (SSO = T-0105, not yet WorkOS).
  Superseded decisions link to their ADR.
- **FR-IMP-02** `AGENTS.md` is a complete, project-specific operating manual: real module map,
  shipped architecture, schema-`hub` rule, the section-by-section state, and the SDD workflow —
  enough that a fresh agent can orient without reading the whole tree.

### Config correctness (P2)
- **FR-IMP-03** `config/rbac.json` catalogs every permission referenced by a module manifest.
  The ITSM manifest's `itsm.ticket.create/edit/close` and `itsm.comment.create` are added (or the
  manifest and code are reconciled to the catalog). Preset roles grant a coherent set.
- **NFR-IMP-01** A test asserts every `requiredPermission` in every manifest exists in `rbac.json`
  (no manifest may reference an undefined permission). Runs in `pnpm verify`.

### Menu integrity (P3)
- **FR-IMP-04** No nav entry visible to a seeded tenant resolves to a 404. Options per entry:
  ship the real page, ship an honest "coming soon" module-scaffold page, or gate the entry out of
  the menu until its page exists. The choice is recorded per entry.
- **FR-IMP-05** The Audit Log admin page (`/admin/audit`) is real — `audit_log` is already
  populated; it is a read-only, tenant-scoped, paginated view (a trust surface per spec §Trust).

### Dashboard (P4)
- **FR-IMP-06** The tenant dashboard shows live, tenant-scoped operational metrics from existing
  tables: open/breaching tickets (if ITSM active), AI spend this month, workflow run success rate,
  and a recent-activity feed from `audit_log`. Widgets render only for active modules. No static
  placeholder copy.

### Visual system (P5)
- **FR-IMP-07** A documented design direction (ADR-003: palette, type scale, layout signature,
  motion policy) derived from the product's subject (calm, trustworthy operations cockpit), applied
  consistently across the shell, dashboard, ITSM, AI, marketplace, and the gate. Tokens live in
  `design/tokens.json`; no hardcoded hex in components.

## Acceptance

1. `README`/`0002`/`0004` contain no reference to BullMQ/Redis/Railway/AWS-ECS/Terraform as the
   current stack; each superseded line points to its ADR. `AGENTS.md` lists the real section map.
2. `pnpm verify` includes the manifest↔RBAC consistency test; it is green.
3. Every menu entry for `grand-vista-hotel`, `novatech-msp`, `lex-partners-legal` resolves to a
   non-404 screen (spot-checked in production).
4. The dashboard shows real numbers that change when underlying data changes.
5. The design direction is documented in ADR-003 and visibly applied on ≥ the shell + dashboard +
   one module, with the quality floor met (responsive, keyboard focus, reduced-motion).

## Out of scope (tracked elsewhere)

- M6 Agent Builder (`/ai/agents`) and Document Intelligence — `specs/0005-tasks.md` T-0601+.
- Real SSO (T-0105). The demo-mode gate protects the app meanwhile.
- Full build-out of the 14 not-yet-real business modules — this wave removes dead ends and lands
  the pattern; each module is its own later milestone.
