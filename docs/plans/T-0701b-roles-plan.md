# Plan técnico — T-0701b: editor de roles

**Estado:** APROBADO por el propietario (2026-12-11). Tareas 1–9 hechas (implementado y verificado en local; revisión del CTO pendiente).
**Spec:** `specs/0012-role-editor.md` (APPROVED; OQ-027..OQ-031 resueltas: A, A, A, A, B) · **ADR previsto:** ADR-008 (tarea 9).
**Etiquetas:** Verified = comprobado hoy en el repo · Proposed · Pending · Unknown.

## 1. Estado de partida (Verified, repo)
- `hub.role`: `id, tenant_id, name, permissions text[], created_at, updated_at`; único `(tenant_id, name)` (sensible a mayúsculas; el «sin distinguir mayúsculas» de FR-ROL-01 lo aplica el planificador, sin migración); RLS FORCE + `tenant_isolation`; ya incluida en `rls-check`.
- `listTenantRoles` (solo lectura); `permissionsCover` y reglas anti-escalada en `packages/db/src/invitations/plan.ts`; `InvitationDeniedError(code, reason)` y `mapDenied` en el router `members`; catálogo en `config/rbac.json` (cargado y validado con Zod en `@hub/core`/config — a confirmar en la tarea 1).
- `createInvitation`, `changeMember` y `acceptInvitationsForSignIn` leen el rol **sin bloquear su fila** (Verified).
- `membership.role_id` e `invitation.role_id`: `ON DELETE SET NULL`.

## 2. Arquitectura afectada
`packages/db` (planificador `roles/plan.ts`, consultas `queries/roles.ts`, ajuste de bloqueo en `invitations.ts` y `invitation-accept.ts`) · router tRPC `roles` + `lib/roles/schemas.ts` · UI en `admin/users` (o `admin/roles`, ver riesgos) · `messages/{en,es}.json` · documentación. **Sin migración de esquema** (NFR-ROL-05).

## 3. Tareas (TDD en cada una; `pnpm verify` al cerrar; commit y push por tarea)
| # | Tarea | Notas / riesgo |
|---|---|---|
| 1 | **Planificador puro + Zod** (`roles/plan.ts`): validación de nombre y permisos contra el catálogo (comodines de dominio, sin `*`, sin duplicados, ≤ 100), `planCreateRole`, `planUpdateRole`, `planDeleteRole` con FR-ROL-03/04/05/06/07/10. Tests unitarios primero + mutaciones | Sin E/S; reutiliza `permissionsCover` |
| 2 | **Repositorio** `queries/roles.ts`: `listRolesWithUsage` (miembros activos/suspendidos e invitaciones pendientes), `createRole`, `updateRole` (bloqueo `FOR UPDATE` del rol, comparación de `version` como `updated_at::text`, diff en el audit), `deleteRole`; audit `iam.role.create|update|delete` en la misma transacción, sin datos personales. Integración con BD real | Filtro `tenant_id` explícito; `version` con microsegundos |
| 3 | **Bloqueo del rol al asignarlo** en `createInvitation` y `changeMember` (set_role) (`FOR SHARE` sobre el rol; **hecho**). `acceptInvitationsForSignIn` **no se toca**: ya bloquea la fila de la invitación con `FOR UPDATE` y el borrado de un rol hace `SET NULL` sobre esa misma fila, así que se serializan sin cambios (ver MEMORY.md) para que borrar/editar no corra con asignar (FR-ROL-09). Test de carrera determinista que falla sin el bloqueo | **Toca la ruta de login (security-critical): revisión del CTO**; regresión de los tests de T-0701a |
| 4 | **Test cross-tenant de `role`** (leer, editar y borrar un rol de otro tenant con id conocido falla) | Falla sin el filtro de tenant |
| 5 | **Router tRPC `roles`** (`list`, `create`, `update`, `delete`), `permissionProcedure('platform.users.manage')`, Zod estricto en entrada y salida (sin `tenantId`), `InvitationDeniedError` → `TRPCError` con razón estable; pruebas con sesiones reales (`AUTH_MODE=entra`) | Razones nuevas: `owner_role_protected`, `permission_exceeds_actor`, `unknown_permission`, `role_in_use`, `self_lockout`, `stale_role`, `name_taken` |
| 6 | **UI lista, crear y editar** (selector agrupado de permisos del catálogo con etiquetas ES/EN, nº de miembros afectados, confirmación al quitar permisos de un rol en uso, manejo de `stale_role`) | Accesible: fieldset/legend por dominio, `role=alert`, teclado |
| 7 | **UI borrar** con confirmación y razón `role_in_use` (enlace a los miembros afectados); rol Owner sin acciones | |
| 8 | **i18n ES+EN, a11y (axe, teclado, 390 px) y E2E** Playwright con sesiones reales: Admin no concede lo que no tiene ni toca el Owner; no borra un rol en uso; auto-bloqueo; `stale_role` con dos contextos | Auditoría axe solo en scratchpad (sin dependencia nueva) |
| 9 | **Documentación:** ADR-008, `0003-data-model.md`, `AGENTS.md`, `CTO-GUIDE.md`, `MEMORY.md`, `0005-tasks.md` | |

## 4. Cambios de base de datos
Ninguno. Cambio de comportamiento: el rol pasa a bloquearse al asignarlo (tarea 3). **Rollback:** revertir los commits; los roles creados o editados siguen siendo filas válidas de `hub.role`.

## 5. Riesgos
| Riesgo | Mitigación |
|---|---|
| Escalada de privilegios editando el rol propio | FR-ROL-04 con tests y mutaciones; permisos siempre ⊆ los del actor |
| Dejar al tenant sin gestores | Owner inmutable + último Owner protegido (T-0701a); auto-bloqueo (FR-ROL-07) |
| Cambio en la ruta de login (tarea 3) | Cambio mínimo (`FOR SHARE`), tests de T-0701a como regresión, revisión del CTO |
| Ubicación de la UI (`admin/users` ya es larga) | Decidir en la tarea 6: sección nueva en la misma página (por defecto) o ruta `admin/roles` + entrada de menú (requiere permiso en `rbac.json`, ya existe `platform.users.manage`) |
| Catálogo que cambia entre despliegues (clave obsoleta) | Se muestra como «desconocida»; solo se puede quitar |
| Efecto inmediato sobre todos los miembros | Confirmación con el nº de afectados; auditoría con diff |

## 6. Validación
`pnpm verify` completo con PG16 efímero + `rls-check`; Playwright en modo `entra` con sesiones sembradas; axe en scratchpad. **Pending/Unknown:** PG17/CI/Actions, Entra real, lector de pantalla.

## 7. Fuera de este plan
Permisos personalizados fuera del catálogo, permisos por usuario, herencia, edición de `rbac.json`, T-0702, correo, T-1054.
