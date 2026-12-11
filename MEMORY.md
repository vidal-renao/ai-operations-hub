# MEMORY — índice de estado de AI Operations Hub

> Índice corto de estado. Las reglas viven en `CLAUDE.md` y `AGENTS.md`; no se repiten aquí.
> Etiquetas: **Verified** = comprobado en el repo hoy · **Pending** = reportado o planeado, no reproducido · **Unknown** = no comprobable desde esta sesión.

## Estado actual

- **Fecha:** 2026-12-11 — **Verified**
- **Rama:** `claude/practical-darwin-srlktt`, igual que `origin/main` (0 por delante, 0 por detrás) — **Verified** (árbol limpio al verificar)
- **HEAD de código verificado:** `0195ec4` (versión 0.2.0); trabajo T-1053 posterior en la rama de trabajo, ver sección T-1053 — **Verified**
- **Auth:** sigue en modo demo; `apps/web/src/lib/auth.ts` usa `actorId: 'demo-user'` (línea 33) — **Verified**
- **Spec CRM** `specs/0010-crm.md`: APPROVED por el propietario el 2026-12-05 con las recomendaciones de OQ-003..OQ-011 — **Verified**

## Tarea activa

- **En curso:** CRM (spec 0010, §8 plan de tareas). Tareas 1–4 hechas en repo; tarea 5 pendiente.
  1. Esquema + migración hub_020 + RLS (`supabase/migrations/hub_020_crm_schema.sql`): **aplicada** en el proyecto compartido `focgfmhgfmhmcbywwsej` (2026-12-06, autorizado por el propietario). Verificada con consultas de solo lectura: RLS enabled+forced, política `tenant_isolation` con `(SELECT current_setting(...))`, ACL `authenticated=arwd`, índices presentes — **Verified** (BD). Rama de Supabase rechazada; no se usó.
  2. Repositorios, esquemas Zod, tRPC y auditoría, con tests (`e6e233e`, `74d1abf`) — **Verified** (en repo, con tests)
  3. Pantallas de cuentas, contactos y deals + i18n ES/EN (`e3817a0`, `e4d7693`, `39297e4`): auditada, fixes aplicados; **navegador NO verificado** — **Verified** (repo) · **Pending** (navegador)
  4. Cambio de etapa en el detalle del deal (`d3bb008`, FR-CRM-07): auditada, fixes aplicados; **navegador NO verificado** — **Verified** (repo) · **Pending** (navegador)
  5. Semilla demo, E2E y sustitución del ComingSoon de CRM — semilla y E2E **Verified** en local sobre una base PostgreSQL 16 efímera (21/21 E2E, `db:seed` idempotente, `rls-check` en verde). Sin job de CI con BD: los minutos gratuitos de Actions bloquean el job, así que la verificación se ejecuta en local. **Pending**: validar en PostgreSQL 17 y en navegador contra la base compartida.
- **T-1053 (Fase C) — en curso:** tareas 1–7 del plan implementadas tras `AUTH_MODE` (por defecto `demo`, producción sin cambios). Ver sección "T-1053 (2026-12-11)". Casilla abierta en `specs/0005-tasks.md` — **Verified**
- **Bloqueada por:** credenciales y configuración de Entra ID, y revisión del CTO sobre el trabajo de auth crítico (security-critical); ver «Siguiente paso — guía para el CTO» — **Pending**

## Decisiones recientes

- **ADR-001** — Cola Postgres + `pg_cron` (sustituye BullMQ/Railway) — `specs/adr/ADR-001-postgres-queue-pg-cron.md` — **Verified**
- **ADR-004** — Almacenamiento y extracción de documentos (M6b, Accepted) — `specs/adr/ADR-004-document-storage-and-extraction.md` — **Verified**
- **ADR-005** — Voyage AI como proveedor de embeddings tras `embed()` (Accepted) — `specs/adr/ADR-005-voyage-embeddings.md` — **Verified**
- **ADR-006** — Auth.js v5 + Microsoft Entra ID sobre `hub.user`/`membership`/`role` (Accepted, 2026-07-16) — `specs/adr/ADR-006-real-auth-authjs-entra.md` — **Verified**
- **Spec 0009** — Real auth (APPROVED 2026-07-16) — `specs/0009-real-auth.md` — **Verified**
- **Spec 0010** — CRM (APPROVED 2026-12-05) — `specs/0010-crm.md` — **Verified**
- **OQ-003, 004, 007, 008, 010, 011** — RESOLVED (aprobados 2026-12-05) — `specs/OPEN-QUESTIONS.md` — **Verified**

## Evidencias (estado de verificación)

- Mapa de secciones de `AGENTS.md` contrastado con rutas y manifiestos del repo — **Verified** (2026-07, sin re-verificar hoy)
- `pnpm typecheck` (`tsc -b`) en HEAD `39297e4`: OK — **Verified**
- `pnpm lint` (`eslint . --max-warnings 0`) en HEAD `39297e4`: OK — **Verified**
- `pnpm test` en HEAD `39297e4`: 27 ficheros, 376 pasados, 1 omitido, 7 todo — **Verified**
- `rls-check` **passed** contra una base PostgreSQL 16 efímera con el baseline `supabase/baseline/hub_structure.sql` (no la base compartida) — **Verified** (local) · **Pending** (PostgreSQL 17)
- `pnpm verify` completo (typecheck, lint, test, rls-check) con `DATABASE_URL` local: **Verified** (local) · **Pending** (CI, sin minutos gratuitos asignados)

## Ola MVP (2026-12-07)

- `512124e`: dashboard/audit con filtro explícito de tenant (el rol de la app tiene BYPASSRLS), widgets CRM, semilla CRM enriquecida — **Verified** (local PG17)
- `0c6f21f`: `tenantId` obligatorio en consultas por id (agentes, workflows, documentos, tickets, comentarios); `addComment` verifica el tenant del ticket — **Verified** (local PG17, test falla sin los filtros)
- Páginas de solo lectura: Users & Roles, Assets, Settings; semilla demo de ITSM (4 activos, 5 tickets) — **Implemented** · **Verified** (local, capturas)
- Auditoría independiente (Sonnet 5.5, solo lectura) de 260568f..30fa0bf: sin bloqueos; corregidos I-1 (mutadores de workflow_run con tenant), I-3/I-4 (tests exigen rol BYPASSRLS y datos de otro tenant), I-5 (ticket→activo del mismo tenant), N-1 (NOT_FOUND en vez de 500), N-6 (permiso en Audit) — **Verified** (local, con mutaciones)
- OQ-014/OQ-016 resueltas: CI y E2E con Postgres efímero (`pgvector/pgvector:pg17`) y `scripts/ci-db-init.sh`; ya no se usa `secrets.DATABASE_URL` — **Verified** (local, 435 tests) · **Unknown** (GitHub Actions, sin minutos)
- **Pending:** desplegar a producción (requiere autorización); OQ-017 (tenant elegido por el cliente hasta T-1053); edición (T-0701/T-0702); Knowledge Base aún ComingSoon

### Ola i18n + responsive (2026-12-07, sin desplegar)
- **Implemented/Verified (local):** namespace `platform` ES/EN (menú, dashboard, users, assets, settings, audit, coming-soon), componentes compartidos `components/page.tsx`, menú móvil (`MobileNav`), `e2e/platform.spec.ts`. `pnpm verify` OK; Playwright 35/35 con PG17 local.
- **Verified:** auditoría independiente (Sonnet 5.5 medium) sin críticos; endurecimiento aplicado (permiso dashboard, tope de página en audit, Escape en menú, pie © VIDAL ECOSYSTEM + versión 0.2.0). E2E 40/40, verify OK.
- **Pending:** merge y despliegue (requieren autorización); test de acceso denegado (getSession devuelve `["*"]` hasta T-1053).

### Verificación `pnpm verify` (2026-12-11, HEAD `0195ec4`)
- `pnpm install --frozen-lockfile`, `typecheck`, `lint` (`--max-warnings 0`): OK — **Verified**
- `pnpm test` con BD local: 441 pasados, 1 omitido (de 442), incluidos los 3 ficheros de integración cross-tenant. Sin `DATABASE_URL` pasan 421 y se omiten 21 — **Verified** (local)
- `rls-check`: OK (esquema, tablas service-role-only y prueba cruzada entre tenants). `pnpm verify` completo con exit 0 — **Verified** (local)
- Entorno: PostgreSQL **16** efímero + `postgresql-16-pgvector` (apt), baseline aplicado con `scripts/ci-db-init.sh` y `DATABASE_URL=...?sslmode=disable` (sin esa opción los tests de integración fallan por TLS). `rls-check` exige `pnpm db:seed` previo (≥2 tenants). No se tocó la base compartida; el clúster se eliminó al terminar.
- **Pending:** PostgreSQL 17 (el CI usa `pgvector/pgvector:pg17`); E2E Playwright y navegador no ejecutados en esta sesión; **Unknown:** GitHub Actions (sin minutos).

### T-1053 (2026-12-11, sin desplegar)
- **Decisiones del propietario:** OQ-018 A (solo usuarios preexistentes, sin alta automática) y OQ-019 A (`getSession()` async + `AUTH_MODE=demo|entra`, `demo` por defecto) — **Verified** (`specs/OPEN-QUESTIONS.md`)
- **Implemented:** hash SHA-256 del token de sesión (`auth-session-token.ts`, `auth-adapter.ts`), validación `iss`/`tid` (`auth-entra.ts`), resolución de sesión pura (`auth-session.ts`), consultas `@hub/db` (`queries/auth.ts`), `permissionProcedure` con `sessionFor`, Copilot protegido, adaptador propio (`auth-hub-adapter.ts`; sustituye a `@auth/drizzle-adapter`, retirado), decisión de login (`auth-signin.ts`), ruta `/api/auth/*` y `/login` ES/EN — commits `80c1de1`, `f4ac07d` y el de esta tarea 4
- **Verified (local, PG16 efímero):** `pnpm verify` en verde (tests de integración reales incluidos: cross-tenant por tRPC con sesión real, 9 casos; consultas de sesión/identidad). Con la regla de membresía por tenant mutada, el test de BD falla — **Verified**
- **Verified (humo HTTP, build de producción, `AUTH_MODE=entra`, credenciales Entra ficticias):** `/login` 200; `/api/auth/providers` lista Entra; sin sesión → 307 `/login`; miembro → 200; otro tenant → 404 (páginas) y 403 (tRPC y Copilot); sesión caducada → 307; Auth.js lee la sesión vía el adaptador con hash. Con `AUTH_MODE` sin definir: `/login` y `/api/auth/*` → 404 y el comportamiento es el de antes; E2E Playwright 40/40 — **Verified**
- **OQ-020 A (aprobada e implementada, 2026-12-11):** lista de tenants Entra permitidos por entorno (`AUTH_ALLOWED_ENTRA_TENANTS`), obligatoria y fail-closed, comprobada en cada login — **Verified** (tests unitarios; sin login real)
- **Selector de tenant hecho (2026-12-11):** `/` en modo `entra` lista solo las membresías activas del usuario (0 → aviso, 1 → redirección, >1 → selector ES/EN); `decideLanding` + `listUserTenants` con tests; humo HTTP en build de producción (sin sesión → `/login`; 1 → 307 al dashboard; 3 → selector con enlaces; 0 → aviso; ES; otro tenant → 404). Membresía suspendida: cubierta por test de BD, no por el humo. Modo demo: `/` sin cambios — **Verified** (local)
- **Tarea 8 (documentación) hecha:** `specs/adr/ADR-006` (enmiendas A1–A6, estado de despliegue y riesgos residuales) y `specs/0003-data-model.md` (user/account/session/membership, invariantes y ERD) — **Verified** (contrastados con `hub_012`, `schema/*.ts` y el código; es documentación, sin ejecución)
- **Cierre de sesión y cambio de tenant hechos (2026-12-11, ADR-006 A8):** menú de cuenta en la barra lateral (en móvil, arriba del panel para no depender del scroll); "Cerrar sesión" borra la fila `hub.session` y la cookie (verificado en navegador: filas 1→0, cookie antigua rechazada, también en 390 px); "Cambiar de organización" solo con >1 membresía activa. `pnpm verify` 526 tests + `rls-check`; E2E demo 40/40 — **Verified** (local, PG16 efímero)
- **Tests del menú de cuenta (2026-12-11):** `account-menu.test.ts` (4: botón de cierre, enlace solo con `canSwitch`, etiquetas traducidas, borde según posición) y `auth-actions.test.ts` (3: demo → redirect, entra → `signOut` a `/login`, `AUTH_MODE` inválido → falla cerrado). `vitest.config.ts` usa `jsx: automatic`. Mutando `canSwitch` y el borde, los tests fallan — **Verified** (renderizado SSR, sin DOM: no cubre clics; eso lo cubre solo la prueba manual en navegador)
- **Preparación del login real (2026-12-11):** `docs/runbooks/entra-login-setup.md` (registro de la app, `email` como claim opcional, datos previos, checklist de aceptación) y `pnpm --filter @hub/web auth:preflight` (comprobación offline: nombres/formato, sin valores ni red; calcula la redirect URI `<AUTH_URL>/api/auth/callback/microsoft-entra-id`; 12 tests). **Proposed** el runbook; ningún viaje real a Entra ejecutado
- **Script de primeros usuarios (2026-12-11):** `pnpm --filter @hub/db provision-users <file.json>` — dry-run por defecto; `--apply --confirm-host <host>` para escribir; no crea tenants ni roles, no toca membresías existentes (conflicto = bloquea), idempotente, auditoría `iam.membership.provision` sin email, post-check. 10 tests unitarios + 3 de integración con BD real; CLI probado en PG16 efímero (dry-run, apply sin confirmación rechazado, apply, repetición = noop, tenant inexistente = error). **No ejecutado contra Supabase compartido** — requiere aprobación del CTO
- **Pending:** login OIDC contra una app real de Entra ID (credenciales del propietario y lista de `tid` permitidos); revisión de seguridad del CTO; PG17; CI — **Pending** · **Unknown** (Actions)
- **Supuestos no cubiertos por la spec:** sesión `database` de 8 h con refresco cada hora; el enlace del primer login exige membresía activa en cualquier tenant (consulta entre tenants que devuelve solo un booleano)

## Bloqueos

- **Auth en modo demo:** la protección real llega con T-0105 / T-1053 — **Verified**
- **Migración hub_020 (CRM):** aplicada en BD (2026-12-06). Tests cross-tenant reales (`packages/db/src/__tests__/crm-cross-tenant.integration.test.ts`, 9 tests) ejecutados en local: pasan, y con la política de `crm_deal` relajada fallan 3 — **Verified** (local) · **Pending** (base compartida, CI).
- **OQ-012 OPEN:** `input.tenantSlug` no está ligado al tenant del contexto en los procedimientos tRPC. Riesgo P0 latente cuando llegue T-0105 — **Verified** (OPEN) · **Pending** (riesgo P0)
- **OQ-013 OPEN:** el `errorFormatter` de tRPC no sanea los mensajes de `INTERNAL_SERVER_ERROR`; también impide que `cause.field` llegue al formulario CRM (§8, seguimiento d) — **Verified** (OPEN)
- **hub_021 (2026-12-06):** `REVOKE SELECT ON hub.organization FROM anon` aplicada en el proyecto vivo, por decisión del propietario. Verificado con consultas de privilegios; ningún código usa la clave anónima sobre `organization` — **Verified**
- **hub_022 (2026-12-07):** `REVOKE SELECT, INSERT, UPDATE, DELETE` de `authenticated` sobre `hub.session` y `hub.account`, aplicada en el vivo tras aprobación del propietario. Verificado: privilegios de `authenticated` 100 → 92; `itsm_ticket` intacto — **Verified** (vivo)
- **OQ-005 pendiente:** plazo de retención de datos CRM (decisión del CTO) — **Verified** (pendiente en OQ)
- **OQ-006 pendiente:** rol por defecto con `crm.record.manage` — **Verified** (pendiente en OQ)
- **Seguimientos de backend CRM fuera de alcance:** (a) nombre de cuenta por lote, (b) filtro `contactId` en `listDeals`, (c) búsqueda de cuentas en selects, (d) `cause.field` vía `errorFormatter` (OQ-013) — **Verified** (`specs/0010-crm.md` §8)

## Siguiente paso — guía para el CTO (actualizada 2026-12-11)

Estado: T-1053 (Fase C) implementado tras `AUTH_MODE` (por defecto `demo`); producción sin cambios. Falta lo siguiente, en orden de dependencia. Etiquetas: **Pending** = por hacer · **Unknown** = no comprobado.

**A. Decisiones y aprobaciones (CTO / propietario)**
1. **Revisión de seguridad de auth** — ADR-006 (enmiendas A1–A8), `docs/plans/T-1053-auth-plan.md`, código en `apps/web/src/lib/auth-*.ts`, `packages/db/src/queries/auth.ts`, `server/trpc.ts`. Es trabajo security-critical: sin esta revisión no se pasa a producción — **Pending**
2. **R3:** conservar o eliminar `hub.user.auth_user_id` (sin uso; ADR-006) — **Pending**
3. **Aprobar la ejecución de `provision-users` contra el Supabase compartido** (`focgfmhgfmhmcbywwsej`), con la lista real de primeros usuarios (email, tenant, rol) que aporta el propietario. Hasta entonces solo se ha probado en PG16 efímero — **Pending**
4. **Cutover T-1054 (`AUTH_MODE=entra` en producción):** requiere confirmación explícita y un plan de vuelta atrás (poner `AUTH_MODE=demo` y redesplegar). Su ejecución cierra OQ-012 y OQ-017 — **Pending**
5. **OQ-005** plazo de retención de datos CRM · **OQ-006** rol por defecto con `crm.record.manage` · **OQ-013** sanear `INTERNAL_SERVER_ERROR` en tRPC · **OQ-015** índices únicos de clave natural en CRM — **Pending** (`specs/OPEN-QUESTIONS.md`)
6. **OQ-020 opción B** (pre-vincular `tid`+`oid` por invitación): se decide al llegar T-0701. Hoy la clave de identidad sigue siendo el `sub` de Auth.js — **Pending**

**B. Aportaciones del propietario (nunca por chat ni en el repo; `request_credential` o variables del host)**
1. Registrar la app en Entra siguiendo `docs/runbooks/entra-login-setup.md` (multi-tenant, redirect URI Web, claim opcional `email`) y facilitar `AUTH_MICROSOFT_ENTRA_ID_ID` y `_SECRET` — **Pending**
2. `AUTH_SECRET` (≥ 32 caracteres), `AUTH_URL` y `AUTH_ALLOWED_ENTRA_TENANTS` (UUIDs de los directorios permitidos) — **Pending**
3. Fecha de caducidad del secreto de cliente anotada (caducado = login caído) — **Pending**

**C. Verificación antes del cutover**
1. `pnpm --filter @hub/web auth:preflight` en verde con la configuración real — **Pending**
2. Login OIDC real en local/preview con la checklist del runbook §4 (evidencias en `docs/qa/`): usuario permitido, `tid` no permitido, usuario sin `hub.user`, tenant ajeno (404/403), cierre de sesión — **Pending** (ningún viaje real a Entra ejecutado)
3. Consentimiento de `User.Read` por usuarios de otros directorios: depende de la política de cada uno — **Unknown**
4. `pnpm verify` completo — **Verified** en local con PG16 efímero (558 tests, 1 omitido, `rls-check` OK, 2026-12-11) · **Pending** en PG17 · **Unknown** en GitHub Actions (sin minutos)

**D. Ya resuelto (no requiere acción):** OQ-018, OQ-019, OQ-020 A, OQ-009 y OQ-016; hub_020 aplicada (2026-12-06); selector de tenant, cierre de sesión y cambio de organización, script de primeros usuarios y preflight implementados — **Verified** (local).
