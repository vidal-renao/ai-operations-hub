# 0012 — Editor de roles (T-0701b)

**Status:** APPROVED (decisiones OQ-027..OQ-031 aprobadas por el propietario 2026-12-11 con las recomendaciones A, A, A, A, B; QA de la spec hecha, ver 2.1) · **Depende de:** spec 0011 / ADR-007 (T-0701a), `config/rbac.json`, `hasPermission` · **Plan:** `docs/plans/T-0701b-roles-plan.md` **pendiente de aprobación**

> No se implementa hasta que el propietario apruebe el plan. Lo no cubierto va a `OPEN-QUESTIONS.md`.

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

## 2. Decisiones aprobadas
OQ-027 A (crear, editar, borrar) · OQ-028 A (borrar bloqueado si el rol está en uso) · OQ-029 A (Owner inmutable, sin escalada, sin auto-bloqueo) · OQ-030 A (solo catálogo + comodines `dominio.*`, nunca `*`) · OQ-031 B (control optimista de concurrencia).

### 2.1 Aclaraciones de QA de la spec (2026-12-11)
- **FR-ROL-10 (nuevo, OQ-031 B):** al editar, el cliente envía la `version` que leyó; si el rol cambió, `CONFLICT` `stale_role` y no se escribe nada. La versión es `updated_at` **como texto con precisión de microsegundos** (un `Date` de JS pierde microsegundos y la comparación fallaría); se compara en SQL dentro de la transacción con el rol bloqueado.
- **Concurrencia borrar/asignar (FR-ROL-09) toca código de T-0701a:** hoy `createInvitation`, `changeMember` y la aceptación en el login comprueban que el rol existe **sin bloquear su fila** (Verified: solo `.for('update')` sobre invitación y membresías en `invitations.ts` / `invitation-accept.ts`). Se añadió un bloqueo compartido (`FOR SHARE`) del rol en `createInvitation` y `changeMember` (tarea 3, hecho). **La aceptación en el login no se modifica:** ya bloquea la fila de la invitación y borrar un rol hace `SET NULL` en esa misma fila, así que se serializan (ADR-008, decisión 8).
- **Auto-bloqueo (FR-ROL-07):** se evalúa contra los roles de las membresías activas del actor. En `AUTH_MODE=demo` el actor no es un `hub.user` (`actorId` no UUID, permisos `*`): la regla no se aplica a ese actor; en `entra` sí.
- **Tenant sin ningún rol Owner:** el rol «protegido» se define por contenido (`*` en sus permisos), no por nombre; si no existe ninguno, no hay nada que proteger y la creación de uno con `*` sigue prohibida (FR-ROL-05).
- **Sin riesgo de bloqueo global:** mientras exista un Owner activo (protegido por T-0701a) el tenant conserva quien gestiona usuarios, aunque otros roles pierdan `platform.users.manage`.
- **Rol vacío** (sin permisos) es válido; sus miembros ven «sin acceso». La UI pide confirmación al quitar permisos de un rol en uso, mostrando el nº de miembros afectados.
- **Permiso obsoleto:** si una clave guardada ya no está en el catálogo, se muestra como «desconocido» y puede quitarse pero no volver a añadirse.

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
| FR-ROL-10 | Cuando se edite un rol, el sistema deberá comparar la `version` enviada con la actual y rechazar la edición si cambió. | `CONFLICT` `stale_role`; sin escritura; la UI recarga y avisa. |
| FR-ROL-09 | Cuando se borre un rol sin uso, el sistema deberá eliminarlo y auditarlo. | audit `iam.role.delete`; mutaciones concurrentes (borrar vs asignar) resueltas con bloqueo de fila: nunca queda un miembro apuntando a un rol borrado ni borrado de un rol recién asignado. |

## 4. Requisitos no funcionales
- **NFR-ROL-01 Aislamiento:** filtro `tenant_id` explícito en cada consulta + `withTenant`; test cross-tenant (no se lee ni edita un rol de otro tenant, ni con id conocido).
- **NFR-ROL-02 Seguridad:** reglas en el planificador puro del backend, no solo en UI; mensajes de error con razón estable, sin datos de otros tenants.
- **NFR-ROL-03 Auditoría:** toda mutación escribe `audit_log` en la misma transacción.
- **NFR-ROL-04 i18n/a11y:** ES+EN, etiquetas, `role=alert`, teclado, 390 px, confirmación para borrar y para quitar permisos de un rol en uso.
- **NFR-ROL-05 Sin migración de esquema:** se reutiliza `hub.role` (si la QA detecta la necesidad de una columna, se abrirá una OQ).

## 5. Casos límite
Dos administradores editan el mismo rol a la vez (FR-ROL-10: el segundo recibe `stale_role`); renombrar a un nombre existente con otras mayúsculas; quitar todos los permisos (rol vacío válido: el miembro queda sin acceso); borrar un rol mientras otro admin lo asigna; invitación pendiente con ese rol; rol cuyo permiso desaparece del catálogo; editor que reduce su propio rol; permiso `platform.*` frente a `platform.users.manage` explícito.

## 6. Seguridad y autorización
Permiso en backend; anti-escalada por conjunto de permisos (FR-ROL-04); Owner inmutable (FR-ROL-03); auto-bloqueo (FR-ROL-07); sin `*` asignable; tests cross-tenant y de concurrencia. Cambio de un código sensible (autorización): **revisión de seguridad del CTO recomendada** aunque no toque el login.

## 7. Estrategia de validación
TDD: planificador puro (FR-ROL-03..07) con tests unitarios y mutaciones; repositorio con BD real (concurrencia borrar/asignar con bloqueo, cross-tenant); router tRPC con sesiones reales; E2E Playwright (`AUTH_MODE=entra`) de permisos; axe + teclado + 390 px; `pnpm verify`.

## 8. Plan técnico (boceto; detalle en `docs/plans/T-0701b-roles-plan.md`)
1 Planificador puro + Zod (catálogo de `rbac.json`) + tests · 2 Repositorio (crear, editar, borrar, uso, bloqueos, audit) + integración · 3 Test cross-tenant de `role` · 4 Router tRPC `roles` · 5 UI lista con uso + crear/editar · 6 UI borrar y confirmaciones · 7 i18n y a11y · 8 E2E · 9 Documentación (ADR-008, 0003-data-model, AGENTS.md, CTO-GUIDE) .

## 9. Decisiones
Resueltas: OQ-027..OQ-031 (ver 2). Sin decisiones abiertas para esta spec.
