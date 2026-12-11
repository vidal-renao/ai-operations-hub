# 0012 — Editor de roles (T-0701b)

**Status:** DRAFT — pendiente de QA de la spec y de la aprobación del propietario (decisiones OQ-027..OQ-030 abiertas con recomendación) · **Depende de:** spec 0011 / ADR-007 (T-0701a), `config/rbac.json`, `hasPermission` · **Plan:** se redacta tras aprobar esta spec

> No se implementa nada hasta que el propietario apruebe la spec y el plan. Lo no cubierto va a `OPEN-QUESTIONS.md`.

## 1. Contexto y alcance

**Existe (Verified, repo):** tabla `hub.role` (`@tenant`, `name`, `permissions text[]`, único `(tenant_id, name)`, RLS FORCE + `tenant_isolation`); catálogo de permisos y roles preset en `config/rbac.json`; `hasPermission` (`*`, `dominio.*`, clave exacta); lista de roles **solo lectura** en `admin/users`; `membership.role_id` e `invitation.role_id` con `ON DELETE SET NULL`; reglas anti-escalada y de último Owner ya aplicadas al **asignar** roles a miembros (T-0701a, `invitations/plan.ts`).
**No existe:** crear, renombrar, cambiar permisos o borrar un rol desde la app.
**Riesgo central:** cambiar los permisos de un rol afecta **a todos sus miembros en la siguiente petición** (los permisos se resuelven por request), y borrar un rol en uso deja a sus miembros sin permisos (`SET NULL`). El editor debe impedir tanto la escalada como el bloqueo del tenant.

### 1.1 En alcance (propuesto)
- Listar roles con nº de miembros e invitaciones pendientes que los usan.
- Crear un rol (nombre + permisos), editar nombre y permisos, borrar un rol.
- Reglas de privilegio y de roles protegidos (abajo), auditoría de toda mutación, ES/EN, accesible.

### 1.2 Fuera de alcance
- Permisos personalizados fuera del catálogo `rbac.json` (OQ-030), permisos por usuario (solo por rol), herencia de roles, plantillas por industria editables, edición del catálogo.
- Editar `config/rbac.json` o los presets de la configuración (solo cambian filas de `hub.role` del tenant).
- Settings de organización (T-0702), correo, SCIM.

## 2. Decisiones propuestas (abiertas hasta aprobación)
OQ-027 (alcance CRUD) · OQ-028 (borrado y roles en uso) · OQ-029 (rol Owner protegido y anti-escalada) · OQ-030 (qué permisos se pueden asignar). Las recomendaciones se aplican en los requisitos de abajo; si el propietario elige otra opción, se reescriben los FR afectados antes del plan.

## 3. Requisitos funcionales (EARS)
| ID | Requisito | Criterios de aceptación |
|---|---|---|
| FR-ROL-01 | Cuando un miembro con `platform.users.manage` cree un rol con nombre y permisos, el sistema deberá guardarlo en el tenant. | Nombre recortado, 1–60 caracteres, único en el tenant (`CONFLICT` si existe, sin distinguir mayúsculas); permisos validados (FR-ROL-05); audit `iam.role.create` (sin datos personales). |
| FR-ROL-02 | Cuando se edite el nombre o los permisos de un rol, el sistema deberá actualizarlos y auditar el cambio (permisos añadidos y quitados). | Efecto en la siguiente petición de los miembros; `updated_at` actualizado; audit `iam.role.update` con diff de claves. |
| FR-ROL-03 | El sistema no deberá permitir editar, renombrar ni borrar el rol Owner (el que contiene `*`). | `FORBIDDEN` con razón `owner_role_protected`; garantiza que el tenant siempre conserva quien gestione usuarios. |
| FR-ROL-04 | El sistema no deberá permitir conceder permisos que el solicitante no posea, ni editar o borrar un rol con permisos que el solicitante no posea (sin escalada). | Un Admin no puede añadir `platform.billing.manage` si no lo tiene ni tocar un rol que lo contiene; `FORBIDDEN` (`permission_exceeds_actor` / `role_exceeds_actor`). Misma semántica que `permissionsCover`. |
| FR-ROL-05 | El sistema deberá aceptar solo permisos del catálogo (`rbac.json`) o comodines `dominio.*` de un dominio del catálogo; nunca `*`. | Clave desconocida → `BAD_REQUEST` (`unknown_permission`); `*` → `BAD_REQUEST`; lista sin duplicados, máx. 100. |
| FR-ROL-06 | Si un rol está en uso (miembros o invitaciones pendientes), el sistema deberá impedir borrarlo. | `CONFLICT` con razón `role_in_use` y el recuento; sin cambios. |
| FR-ROL-07 | Cuando un administrador edite un rol que él mismo tiene, el sistema no deberá permitir quitarse `platform.users.manage` (auto-bloqueo). | `PRECONDITION_FAILED` `self_lockout`. |
| FR-ROL-08 | El sistema deberá mostrar el editor solo a quien tenga `platform.users.manage` y comprobar el permiso en backend. | UI y `permissionProcedure`; sin permiso `FORBIDDEN`; otro tenant 404/403. |
| FR-ROL-09 | Cuando se borre un rol sin uso, el sistema deberá eliminarlo y auditarlo. | audit `iam.role.delete`; mutaciones concurrentes (borrar vs asignar) resueltas con bloqueo de fila: nunca queda un miembro apuntando a un rol borrado ni borrado de un rol recién asignado. |

## 4. Requisitos no funcionales
- **NFR-ROL-01 Aislamiento:** filtro `tenant_id` explícito en cada consulta + `withTenant`; test cross-tenant (no se lee ni edita un rol de otro tenant, ni con id conocido).
- **NFR-ROL-02 Seguridad:** reglas en el planificador puro del backend, no solo en UI; mensajes de error con razón estable, sin datos de otros tenants.
- **NFR-ROL-03 Auditoría:** toda mutación escribe `audit_log` en la misma transacción.
- **NFR-ROL-04 i18n/a11y:** ES+EN, etiquetas, `role=alert`, teclado, 390 px, confirmación para borrar y para quitar permisos de un rol en uso.
- **NFR-ROL-05 Sin migración de esquema:** se reutiliza `hub.role` (si la QA detecta la necesidad de una columna, se abrirá una OQ).

## 5. Casos límite
Dos administradores editan el mismo rol a la vez (última escritura gana vs. versión: ver OQ-031 si se exige control optimista); renombrar a un nombre existente con otras mayúsculas; quitar todos los permisos (rol vacío válido: el miembro queda sin acceso); borrar un rol mientras otro admin lo asigna; invitación pendiente con ese rol; rol cuyo permiso desaparece del catálogo; editor que reduce su propio rol; permiso `platform.*` frente a `platform.users.manage` explícito.

## 6. Seguridad y autorización
Permiso en backend; anti-escalada por conjunto de permisos (FR-ROL-04); Owner inmutable (FR-ROL-03); auto-bloqueo (FR-ROL-07); sin `*` asignable; tests cross-tenant y de concurrencia. Cambio de un código sensible (autorización): **revisión de seguridad del CTO recomendada** aunque no toque el login.

## 7. Estrategia de validación
TDD: planificador puro (FR-ROL-03..07) con tests unitarios y mutaciones; repositorio con BD real (concurrencia borrar/asignar con bloqueo, cross-tenant); router tRPC con sesiones reales; E2E Playwright (`AUTH_MODE=entra`) de permisos; axe + teclado + 390 px; `pnpm verify`.

## 8. Plan técnico (boceto, ≤ 10 tareas; se detalla tras aprobar)
1 Planificador puro + Zod (catálogo de `rbac.json`) + tests · 2 Repositorio (crear, editar, borrar, uso, bloqueos, audit) + integración · 3 Test cross-tenant de `role` · 4 Router tRPC `roles` · 5 UI lista con uso + crear/editar · 6 UI borrar y confirmaciones · 7 i18n y a11y · 8 E2E · 9 Documentación (ADR-008, 0003-data-model, AGENTS.md, CTO-GUIDE) .

## 9. Decisiones abiertas
OQ-027, OQ-028, OQ-029, OQ-030 (y OQ-031 si se quiere control de concurrencia optimista). Ver `OPEN-QUESTIONS.md`.
