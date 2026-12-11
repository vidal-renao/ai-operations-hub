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
- **Bloqueada por:** credenciales y configuración de Entra ID, y revisión del CTO sobre el trabajo de auth crítico (security-critical); ver `docs/CTO-GUIDE.md` — **Pending**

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

### T-0701a invitaciones (2026-12-11)
- **Aprobado:** spec `0011` (OQ-021..025: A, C, A, A, A) y plan `docs/plans/T-0701-invitations-plan.md` — **Verified** (decisión del propietario)
- **Tarea 1 hecha:** `supabase/migrations/hub_023_invitation.sql` (tabla `hub.invitation`, RLS ENABLE+FORCE + `tenant_isolation`, índice único parcial pendiente por tenant+email, CHECKs, sin token), `schema/invitation.ts`, `invitation` en `rls-check`, y `scripts/ci-db-init.sh` aplica las migraciones aún no vivas tras el baseline. 9 tests de integración con BD real (RLS con rol `authenticated`, restricciones, SET NULL del rol, CASCADE); `pnpm verify` 567 tests + `rls-check` en PG16 efímero. Con la política eliminada, `rls-check` falla y un test falla — **Verified** (local)
- **No aplicada al Supabase compartido** (requiere aprobación expresa); CI/PG17: **Unknown**. Tarea 2 hecha (abajo); tareas 3–6 hechas (abajo); tareas 7–10: **Pending**
- **Tarea 2 hecha:** `packages/db/src/invitations/plan.ts` (puro, sin E/S): `InviteInputSchema` (Zod), `permissionsCover` (misma semántica que `hasPermission`; repetida porque `@hub/core` depende de `@hub/db`), `planInvite`, `planRevoke`, `planMemberChange`, `invitationState` (caducidad perezosa). Reglas: FR-INV-02/03/04/07/08/09/10/11, límite de pendientes (100), sin escalada (un Admin no invita ni toca a un Owner), último Owner activo protegido, el permiso se comprueba antes de revelar nada del tenant. 27 tests unitarios escritos antes; 4 mutaciones (último Owner, alcance sobre el objetivo, alcance del rol, límite) los hacen fallar; suite 539 pasados — **Verified** (local; tests unitarios sin BD)
- **Tarea 3 hecha:** `packages/db/src/queries/invitations.ts` — `createInvitation`, `listInvitations`, `revokeInvitation`, `changeMember` (cambiar rol, suspender, reactivar), `countPendingInvitations`, `InvitationDeniedError` (código tRPC + razón). Cada función corre en `withTenant`, reúne los hechos, aplica el planificador y escribe + audita en la misma transacción (`iam.invitation.create|revoke`, `iam.member.role_change|suspend|reactivate`, sin email en el payload); filtro `tenant_id` explícito; caducidad perezosa (la invitación vencida se marca `expired` al invitar de nuevo). Último Owner protegido con bloqueo de filas (`FOR UPDATE` sobre los Owners activos). 16 tests de integración con BD real, incluida una carrera determinista (la segunda transacción espera a la primera y se rechaza con `last_owner`); sin el bloqueo ese test falla; sin el filtro de tenant en `revoke` falla otro. `pnpm verify` 610 tests + `rls-check` (PG16 efímero) — **Verified** (local)
- **Tarea 4 hecha (security-critical, pendiente de revisión del CTO):** `decideSignIn` admite un email con invitación vigente (`SignInStore.acceptInvitations` + `findUserEmail`); `acceptInvitationsForSignIn` (`packages/db/src/queries/invitation-accept.ts`) acepta cada invitación aplicable en su propia transacción de tenant: bloquea la invitación, crea el usuario si falta, enlaza la identidad, crea la membresía, cierra la invitación y audita (`iam.invitation.accept`, sin email). Nunca modifica una membresía existente; cualquier conflicto de identidad o rol borrado aborta esa transacción sin dejar usuario/identidad a medias. Se evalúa en **cada** login (FR-INV-05b, por el email guardado del `hub.user`). Se mantienen intactos los 8 casos de OQ-018/OQ-020 (la lista de tenants permitidos se comprueba antes y una invitación no la salta). Razones nuevas sin PII: `invitation_expired|revoked|tid_mismatch|unusable`. Tests: 25 unitarios de `decideSignIn` (rojo→verde), 11 de integración de la aceptación y 6 de `decideSignIn` + BD real; 6 mutaciones detectadas (tid, conflicto de identidad, membresía existente, caducidad, bloqueo de la invitación; este último con una carrera de tres pestañas). **No probado con Entra real** — **Pending**
- **Tarea 5 hecha:** router tRPC `members` (`apps/web/src/server/routers/members.ts`, `lib/members/schemas.ts`, registrado en `_app.ts`): `listInvitations`, `invite`, `revokeInvitation`, `changeRole`, `suspendMember`, `reactivateMember`, todas con `permissionProcedure('platform.users.manage')` (en `entra` contra la membresía del tenant del input), Zod estricto en entrada y salida (sin `invitedBy`/`acceptedByUserId`/`tenantId`), `InvitationDeniedError` → `TRPCError` con código y razón estable (nunca email ni slug), un id de actor no UUID (`demo-user`) pasa como `null`. Límite añadido en el planificador y el repositorio: máx. 10 invitaciones creadas por minuto y tenant (`rate_limit`). Tests: 14 unitarios del router (BD simulada), 9 de integración con la pila real (cookies de sesión reales: invitar/listar, Admin no invita Owner, Viewer FORBIDDEN, sin cookie UNAUTHORIZED, Owner de otro tenant FORBIDDEN/NOT_FOUND, suspender/cambiar rol surten efecto en la siguiente petición, último Owner, revocar), 2 unitarios del planificador y 1 de integración del repositorio. Mutando el permiso exigido o el id de actor, los tests fallan — **Verified** (local, PG16 efímero)
- **Tarea 6 hecha:** UI en `admin/users` (`apps/web/src/components/admin/invite-form.tsx`, `revoke-invitation-button.tsx`, página con tabla de invitaciones y estado pendiente/caducada/revocada/aceptada). Formulario accesible (etiquetas, `aria-invalid`, foco al primer error, `role=alert` solo cuando hay error) con email, rol y tenant Entra opcional; al crear muestra el enlace `/login` con botón de copiar (OQ-022 C: no se envía correo). Errores mapeados a claves i18n estables (`lib/members/form-errors.ts`, 15 tests); nunca se muestra el texto crudo del servidor. ES/EN con test de paridad. Playwright `e2e/invitations.spec.ts` (7 tests, ES+EN: error de campo y foco, invitar → pendiente → repetir = ya invitada → revocar, sin desbordamiento a 390 px) + `platform.spec` admin/users en verde contra `next start` y PG16 efímero. `pnpm verify` exit 0: 59 archivos, 679 tests, 1 omitido, `rls-check` OK — **Verified** (local). Auditoría a11y automática (axe) y prueba con lector de pantalla: **Pending** (tarea 8)
- **OQ-026 abierta:** caducidad (14 días), pendientes (100) y creación por minuto (10), provisionales y parametrizables — **Pending** (decisión del propietario)

## Siguiente paso

Los pendientes y decisiones del CTO viven en [`docs/CTO-GUIDE.md`](docs/CTO-GUIDE.md) (actualizada 2026-12-11). Resumen: revisión de seguridad de auth, credenciales de Entra, aprobación de `provision-users` en el Supabase compartido, cutover T-1054, OQ-005/006/013/015 — **Pending**. `pnpm verify` completo: **Verified** en local (PG16, 2026-12-11) · **Pending** PG17 · **Unknown** Actions.
