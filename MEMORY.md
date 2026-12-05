# MEMORY — índice de estado de AI Operations Hub

> Índice corto de estado. Las reglas viven en `CLAUDE.md` y `AGENTS.md`; no se repiten aquí.
> Etiquetas: **Verified** = comprobado en el repo hoy · **Pending** = reportado o planeado, no reproducido · **Unknown** = no comprobable desde esta sesión.

## Estado actual

- **Fecha:** 2026-12-05 — **Verified**
- **Rama:** `ccr-f9386f64-1bc2wv` — **Verified** (árbol limpio al inicio)
- **HEAD:** `f738960` — `fix(deps): bump next to 15.5.27 (critical RCE advisories)` — **Verified**
- **Auth:** sigue en modo demo; `getSession()` en `apps/web/src/lib/auth.ts` produce `demo-user` — **Verified**

## Tarea activa

- **Ninguna en curso.**
- **Pendiente:** M6.5 · T-1053 (Fase C: flujo Auth.js + Entra ID y `getSession()` real, deny-by-default). Sin marcar en `specs/0005-tasks.md` — **Verified**
- **Bloqueada por:** credenciales y configuración de Entra ID, y revisión del CTO sobre el trabajo de auth crítico (security-critical) — **Pending** (reportado)

## Decisiones recientes

- **ADR-001** — Cola Postgres + `pg_cron` (sustituye BullMQ/Railway) — `specs/adr/ADR-001-postgres-queue-pg-cron.md` — **Verified**
- **ADR-004** — Almacenamiento y extracción de documentos (M6b, Accepted) — `specs/adr/ADR-004-document-storage-and-extraction.md` — **Verified**
- **ADR-005** — Voyage AI como proveedor de embeddings tras `embed()` (Accepted) — `specs/adr/ADR-005-voyage-embeddings.md` — **Verified**
- **ADR-006** — Auth.js v5 + Microsoft Entra ID sobre `hub.user`/`membership`/`role` (Accepted, 2026-07-16) — `specs/adr/ADR-006-real-auth-authjs-entra.md` — **Verified**
- **Spec 0009** — Real auth (APPROVED 2026-07-16) — `specs/0009-real-auth.md` — **Verified**

## Evidencias (estado de verificación)

- Mapa de secciones de `AGENTS.md` contrastado con rutas y manifiestos del repo — **Verified**
- `pnpm install` correcto — **Pending** (reportado; no reproducido aquí)
- `typecheck` correcto — **Pending** (reportado; no reproducido aquí)
- `lint` correcto con `--max-warnings 0` — **Pending** (reportado; no reproducido aquí)
- `pnpm test`: 17 ficheros, 219 pasados, 1 omitido — **Pending** (reportado; no reproducido aquí)
- `rls-check` **no ejecutado**: requiere `DATABASE_URL` — **Unknown**

## Bloqueos

- **Auth en modo demo:** la protección real llega con T-0105 / T-1053 — **Verified**
- **Entradas de nav con `requiredPermission: null`:** **19** de 33 (en `packages/modules/src/manifests/*.ts`). El dato reportado decía 15; el recuento del repo es 19 — **Verified** (discrepancia)
- **Entradas de nav con scaffold (ComingSoon):** 25 de 33; las 8 restantes son reales (Dashboard, Tickets, Copilot, Workflows, Marketplace, AI Agents, Audit, Documents) — **Verified**
- **Spec de CRM:** `specs/0010-crm.md` APROBADA por el propietario (2026-12-05) con las recomendaciones de OQ-003..OQ-011 — **Verified** (docs). Código CRM no iniciado — **Pending**.

## Siguiente paso

1. **CTO:** decidir si arranca T-1053 y aprobar la revisión de seguridad de auth antes de tocar `getSession()`.
2. **CRM:** pendiente de decisión explícita para empezar código/migraciones (requiere autorización separada para cambios en BD); pendientes de OQ-005 (plazo de retención) y OQ-006 (rol por defecto).
3. **Antes de cualquier merge:** ejecutar `pnpm verify` completo, incluido `rls-check` con `DATABASE_URL` — **Pending**.
