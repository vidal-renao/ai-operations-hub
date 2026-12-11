# Plan técnico — T-0701a: invitaciones de usuarios y gestión de miembros

**Estado:** APROBADO por el propietario (2026-12-11). Tareas 1–5 hechas (la 4 requiere revisión del CTO); 6–10 pendientes.
**Spec:** `specs/0011-user-invitations.md` (APPROVED; OQ-021..OQ-025 resueltas con las recomendaciones) · **ADR previsto:** ADR-007 (tarea 10).
**Etiquetas:** Verified = comprobado hoy en el repo · Pending = por hacer · Unknown = no comprobado.

## 1. Estado de partida (Verified, repo)
- `decideSignIn` (`apps/web/src/lib/auth-signin.ts`) y el adaptador (`auth-hub-adapter.ts`, `createUser`/`linkAccount` lanzan `AuthSignupDisabledError`) implementan OQ-018 A; `AUTH_ALLOWED_ENTRA_TENANTS` se comprueba en cada login.
- Permisos por request vía `findActiveMemberPermissions` (solo membresías `active`); `permissionProcedure` + `ctx.sessionFor`.
- Último esquema: `supabase/migrations/hub_022…`; CI aplica el baseline con `scripts/ci-db-init.sh` (hay que comprobar que recoja la nueva migración). Rol de la app con BYPASSRLS ⇒ filtro `tenant_id` explícito + `withTenant`.
- Página `/app/[tenant]/admin/users` de solo lectura; `listTenantMembers`, `listTenantRoles`.

## 2. Arquitectura afectada
`packages/db` (esquema, migración, consultas, planificador puro) · `apps/web/src/lib/auth-signin.ts` y `auth-handlers.ts` (aceptación) · `apps/web/src/server/routers` (router `members`) · UI `admin/users` · `messages/{en,es}.json` · documentación.

## 3. Tareas (TDD en cada una; 1 tarea = 1 cambio; `pnpm verify` al cerrar cada una)
| # | Tarea | Notas / riesgo |
|---|---|---|
| 1 | **Migración `hub_023_invitation.sql`** + `schema/invitation.ts`: tabla `hub.invitation` (spec §2), RLS ENABLE+FORCE + `tenant_isolation`, índice único parcial `(tenant_id, lower(email)) WHERE status='pending'`, CHECK de `status`, `rls-check` y test cross-tenant que falla sin la política | **No se aplica al Supabase compartido sin aprobación expresa**; solo local/CI. Revisión del CTO |
| 2 | **Planificador puro** (`packages/db/src/invitations/plan.ts`) + Zod: reglas FR-INV-02/03/09/10, sin escalada (permisos ⊆ propios, solo Owner toca Owner), último Owner, caducidad perezosa. Tests unitarios primero | Sin E/S; reutiliza la semántica de `hasPermission` de `@hub/core` si existe (a comprobar) |
| 3 | **Repositorio `@hub/db`**: crear, listar, revocar invitaciones; cambiar rol, suspender, reactivar; todo con `audit()` en la misma transacción (sin email en payloads). Tests de integración con BD real | Filtro `tenant_id` explícito en cada consulta |
| 4 | **Aceptación en el login** (security-critical): ampliar `decideSignIn` con el almacén de invitaciones; en cada login aceptar las invitaciones vigentes con `tid` compatible (FR-INV-05/05b/06), transaccional e idempotente ante carrera. Tests: caducada, revocada, `tid` distinto, doble pestaña, usuario enlazado + segundo tenant | **Revisión de seguridad del CTO obligatoria**; sigue sin auto-alta fuera de invitación |
| 5 | **Router tRPC `members`** con `permissionProcedure('platform.users.manage')`, entradas/salidas Zod; errores tipados (`CONFLICT`, `FORBIDDEN`, `PRECONDITION_FAILED`). Tests de permisos y cross-tenant | Límite de invitaciones pendientes (100) y por minuto |
| 6 | **UI invitar / lista / revocar** en `admin/users` (formulario accesible, URL `/login` para copiar, estado y caducidad) | OQ-022 C: sin correo |
| 7 | **UI cambiar rol / suspender / reactivar** con protección del último Owner y confirmación | |
| 8 | **i18n ES+EN y a11y** (etiquetas, `role=alert`, teclado, 390 px) | |
| 9 | **E2E Playwright** invitar → revocar y comprobación de permisos; sin dependencia de Entra real (sesión sembrada como en las pruebas de entra) | La aceptación real con Entra queda **Pending** hasta tener la app |
| 10 | **Documentación:** ADR-007, `0003-data-model.md`, `AGENTS.md`, runbook (`provision-users` como vía de emergencia), `CTO-GUIDE.md`, `MEMORY.md`, `0005-tasks.md` | |

## 4. Cambios de base de datos
Una migración nueva (`hub_023`), solo aditiva: tabla, índices, RLS. Sin cambios en tablas existentes. **Rollback:** `DROP TABLE hub.invitation` (sin dependencias entrantes); si ya hubiera membresías aceptadas, estas permanecen (no dependen de la invitación).

## 5. Dependencias
Ninguna nueva prevista.

## 6. Riesgos
| Riesgo | Mitigación |
|---|---|
| Invitación = autorización previa: quien controle ese email en un directorio permitido la acepta | `AUTH_ALLOWED_ENTRA_TENANTS` + `expected_entra_tid` opcional; revisión del CTO |
| Escalada de privilegios por `platform.users.manage` | Tarea 2 + tests (FR-INV-10) |
| Dejar un tenant sin Owner | FR-INV-09 en planificador y repositorio |
| Carreras en la aceptación | Una transacción + `ON CONFLICT DO NOTHING` + unicidad; test de concurrencia |
| Cambio en código de login ya revisado | Tarea 4 aislada; tests de regresión de las 8 razones existentes |
| Aplicar la migración al proyecto compartido | Solo con tu aprobación expresa; no está en este plan |

## 7. Validación
Por tarea: TDD y `pnpm verify` con PG16 efímero y `rls-check`. Al final: E2E demo 40/40 + los nuevos, y verificación manual del login real cuando exista la app de Entra (**Pending**/**Unknown**). CI y PG17: **Unknown** (Actions sin minutos).

## 8. Fuera de este plan
Editor de roles (T-0701b), correo transaccional, settings (T-0702), cutover T-1054.
