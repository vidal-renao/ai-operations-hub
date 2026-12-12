# Plan técnico — T-0702a: nombre de la empresa y política de invitaciones

**Estado:** APROBADO (propietario, 2026-12-12) · tareas 1–8 hechas y verificadas en local (ver `docs/qa/T-0702a-settings.md`). Spec: `specs/0015-org-settings.md` (APPROVED; OQ-035..038 A).
**Etiquetas:** Verified = comprobado hoy en el repo · Proposed · Pending · Unknown.

## 1. Estado de partida (Verified, repo)
- `hub.organization` (plataforma): sin columnas de ajustes; `name` se lee con `getOrganizationBySlug`; `updateOrganizationModules` es la única escritura existente (Marketplace).
- `createInvitation(db, tenantId, actor, input, opts)` ya acepta `opts.ttlDays` y `opts.maxPending` (por defecto 14 y 100); `maxPerMinute` por defecto 10. El router `members.invite` hoy no pasa opciones.
- Patrón de referencia reciente: roles (T-0701b): planificador puro en `packages/db/src/roles/plan.ts`, repositorio con `RoleActor`, `version = updated_at::text`, router con `permissionProcedure`, `mapDenied`, `iam-shared.ts`, UI cliente con `TrpcProvider`, E2E demo + `AUTH_MODE=entra`.
- `rls-check` (`packages/db/src/rls/check.ts`) lista las tablas `@tenant`; hay que añadir la nueva.
- `admin/settings` (solo lectura, `platform.admin`).
- Migraciones recientes: `hub_023` (aplicada solo local/CI). **Ninguna migración se aplica al Supabase compartido sin aprobación expresa.**

## 2. Arquitectura afectada
Migración `hub_024_org_setting.sql` (tabla `hub.org_setting`: `tenant_id` PK→organization ON DELETE CASCADE, `invitation_ttl_days smallint` CHECK 1..30, `invitation_max_pending smallint` CHECK 1..500, `updated_by`, `created_at`, `updated_at`; RLS ENABLE + FORCE + `tenant_isolation`; sin fila = valores por defecto); esquema Drizzle; planificador puro; repositorio; router `settings`; `members.invite` lee la política; página y formulario cliente; i18n ES/EN; docs.

## 3. Tareas (8; ≤ 10) — TDD, una por vez con tu aprobación
| # | Tarea | Notas |
|---|---|---|
| 1 | **Migración `hub_024` + esquema Drizzle + `rls-check`** | Solo local/CI; rollback `DROP TABLE hub.org_setting`; test de RLS cross-tenant que falla con `USING (true)` |
| 2 | **Planificador puro** (`packages/db/src/settings/plan.ts`): Zod estricto (nombre 1–80 sin control, TTL 1–30, pendientes 1–500, campos desconocidos rechazados), `planUpdateName`, `planUpdateInvitationPolicy` (permisos, `unchanged`, `stale_settings`) | Tests primero; mutaciones |
| 3 | **Repositorio** (`queries/org-settings.ts`): `getOrgSettings` (defaults sin escribir), `updateOrgName`, `updateInvitationPolicy`; `withTenant`, filtro `tenant_id`, audit `iam.org.update` / `iam.org.invitation_policy` en la misma transacción, `version` con microsegundos, bloqueo de fila | BD real: concurrencia `stale_settings`, cross-tenant |
| 4 | **`members.invite` usa la política** (`ttlDays`, `maxPending` de `org_setting`) | Test: cambiar caducidad → la invitación nueva caduca en esa fecha; las existentes no cambian |
| 5 | **Router `settings`** (`get`, `updateName`, `updateInvitationPolicy`) con `permissionProcedure` (`platform.admin`; la política exige además `platform.users.manage`), Zod in/out, mapeo de errores | Sesiones reales (`AUTH_MODE=entra`) |
| 6 | **UI**: `admin/settings` editable (nombre; política de invitaciones solo para quien tenga el permiso doble), `TrpcProvider`, errores en el campo con foco, `role=alert` solo con error, aviso `stale_settings` con recarga | `slug`, `region`, `plan`, `status`, `industry`, módulos siguen solo lectura |
| 7 | **i18n ES/EN + a11y + E2E**: axe (ES/EN, 1280/390), teclado, guarda de contraste, Playwright demo y `entra` (Admin sin `users.manage` no ve la política; Viewer sin acceso; otro tenant 404; `stale_settings` con dos contextos) | Sin dependencia nueva |
| 8 | **Documentación**: ADR-009, `0003-data-model.md`, `AGENTS.md`, `CTO-GUIDE.md`, `MEMORY.md`, `0005-tasks.md` | |

## 4. Riesgos
- Migración nueva: igual que `hub_023`, mientras no se aplique, `admin/settings` fallaría en un despliegue que ya contenga el código (consulta `org_setting`). Mitigación propuesta: leer con tolerancia a «tabla inexistente» **no** (ocultaría errores reales); en su lugar documentar el orden «migración antes del despliegue» en `CTO-GUIDE.md`, como con `hub_023`.
- Cambiar el nombre afecta a cabecera y menú (leído por petición); sin caché que invalidar (**Unknown** si hay caché en Vercel; se comprobará en la tarea 6).
- Política de invitaciones relajada (30 días / 500) amplía la ventana de una invitación mal dirigida: se mantienen los topes y la auditoría.
- Rate limit por minuto sigue fijo (no configurable).

## 5. Fuera de plan
Branding, seguridad, idioma y zona horaria por organización, facturación, API keys; aplicar `hub_024` al Supabase compartido; cambiar `slug`/`region`.
