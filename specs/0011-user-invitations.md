# 0011 — Invitaciones de usuarios y gestión de miembros (T-0701, parte 1)

**Status:** APPROVED (decisiones OQ-021..OQ-025 aprobadas por el propietario 2026-12-11 con las recomendaciones) · **Plan:** `docs/plans/T-0701-invitations-plan.md` **pendiente de aprobación** · **Depende de:** ADR-006, spec 0009, OQ-018/OQ-020

> No se implementa hasta que el propietario apruebe el plan. Los agentes no amplían el alcance más allá de esta spec; lo no cubierto va a `OPEN-QUESTIONS.md`.

## 1. Contexto y alcance

**Existe (Verified, repo):** login Entra tras `AUTH_MODE=entra` que solo admite usuarios preexistentes con membresía **activa** (OQ-018 A); lista de tenants Entra permitidos por entorno (OQ-020 A); página read-only `/app/[tenant]/admin/users` (`listTenantMembers`, `listTenantRoles`); permiso `platform.users.manage` en `config/rbac.json`; script `provision-users` (CLI, sin UI) como arranque; `hub.audit_log` y `audit()` en la misma transacción.
**No existe:** forma de dar de alta a un usuario desde la app, de cambiar su rol, suspenderlo o retirarlo; ni envío de correo (no hay proveedor configurado en el repo).

### 1.1 En alcance (propuesto)
- Invitar a una persona por email a un tenant con un rol existente; listar, revocar y ver el estado de las invitaciones.
- Aceptación en el primer login Entra (sin crear usuarios fuera de una invitación vigente).
- Gestión de miembros: cambiar rol, suspender, reactivar.
- Auditoría de toda mutación; permisos y aislamiento comprobados en backend; ES/EN.

### 1.2 Fuera de alcance (propuesto)
- Editor de roles y permisos (T-0701 parte 2, ver OQ-025), settings (T-0702), SCIM/aprovisionamiento automático.
- Envío de correo (salvo que OQ-022 elija B), invitaciones masivas por CSV, usuarios externos sin Entra (Client Portal).
- Borrado definitivo de usuarios y supresión de datos personales (OQ-005).

## 2. Modelo propuesto (según OQ-021 A)
Tabla `hub.invitation` (`@tenant`, RLS FORCE + política `tenant_isolation` + test cross-tenant): `id`, `tenant_id`, `email` (minúsculas), `role_id`, `status` (`pending|accepted|revoked|expired`), `expected_entra_tid` (nullable, OQ-023), `invited_by`, `expires_at`, `accepted_by_user_id`, `created_at`, `updated_at`. Índice único parcial `(tenant_id, email) WHERE status='pending'`. Sin token secreto: la invitación se acepta autenticándose con Entra con ese email (OQ-022).
Cambio en `decideSignIn` (código security-critical, requiere revisión del CTO): un email sin `hub.user` o sin membresía activa se admite **solo si** existe una invitación `pending` no caducada para ese email, el `tid` está en `AUTH_ALLOWED_ENTRA_TENANTS` y, si la invitación fija `expected_entra_tid`, coincide. La aceptación crea `hub.user` (si falta), `hub.membership` activa y marca la invitación `accepted`, todo en una transacción, con audit.

### 2.1 Decisiones aprobadas
OQ-021 A (tabla `hub.invitation`) · OQ-022 C (sin correo en el MVP; la UI muestra la URL `/login`) · OQ-023 A (`expected_entra_tid` opcional; cierra OQ-020 B) · OQ-024 A (sin escalada; solo Owner gestiona Owners; último Owner protegido) · OQ-025 A (este spec = T-0701a; el editor de roles será T-0701b con su propio spec).

### 2.2 Aclaraciones de QA de la spec (2026-12-11)
- La aceptación se evalúa en **cada** login, no solo en el primero: un usuario ya enlazado invitado a un segundo tenant lo recibe en su siguiente login.
- Se aceptan todas las invitaciones vigentes del email cuyo `expected_entra_tid` esté vacío o coincida con el `tid` del token; las que no coinciden quedan `pending` (no se aceptan ni se revocan). Si el usuario no tiene ninguna membresía activa y ninguna invitación aplicable, el login se rechaza.
- Suspender no borra sesiones: el acceso se corta porque los permisos se resuelven por request sobre membresías `active` (Verified en `findActiveMemberPermissions`).
- La aceptación nunca modifica una membresía existente (p. ej. suspendida): la invitación se deja `pending` y el motivo es `membership_exists`. Si la identidad Entra ya pertenece a otro usuario, o el usuario ya tiene otra identidad enlazada, no se acepta nada (`identity_conflict`) y no se crea ningún usuario. Dos pestañas simultáneas: la perdedora encuentra la invitación ya aceptada por esa misma identidad y entra igualmente.
- Una invitación caducada se marca `expired` de forma perezosa (al consultarla o intentar aceptarla); no hay job.

## 3. Requisitos funcionales (EARS)
| ID | Requisito | Criterios de aceptación |
|---|---|---|
| FR-INV-01 | Cuando un miembro con `platform.users.manage` envíe email + rol, el sistema deberá crear una invitación `pending` con caducidad. | Email validado con Zod y normalizado; rol debe existir en ese tenant; invitación visible en la lista; entrada de audit `iam.invitation.create` sin el email en el payload. |
| FR-INV-02 | Si ya existe una invitación `pending` para el mismo email y tenant, el sistema deberá rechazar la nueva. | Error `CONFLICT`; no se crea fila. |
| FR-INV-03 | Si el email ya tiene membresía activa en el tenant, el sistema deberá rechazar la invitación. | Error `CONFLICT`; no se revela membresías de otros tenants. |
| FR-INV-04 | Cuando un administrador revoque una invitación `pending`, el sistema deberá pasarla a `revoked` y dejar de admitir el login por esa invitación. | Login posterior con ese email rechazado (`no_membership`); audit `iam.invitation.revoke`. |
| FR-INV-05 | Cuando el invitado se autentique con Entra (tenant permitido) y tenga invitación vigente, el sistema deberá crear usuario y membresía activa en una transacción y marcar la invitación `accepted`. | Idempotente ante doble clic/carrera (una sola membresía); audit `iam.invitation.accept`; aterriza en el tenant (selector A7). |
| FR-INV-05b | Cuando un usuario ya enlazado se autentique y tenga invitaciones vigentes de otros tenants, el sistema deberá aceptarlas (aclaración 2.2). | Dos tenants, un usuario: tras el login tiene las dos membresías; la de `tid` distinto sigue `pending`. |
| FR-INV-06 | Si la invitación está caducada, revocada o fija otro `tid`, el sistema deberá rechazar el login. | Razón registrada (`invitation_expired`, `invitation_revoked`, `tid_mismatch`) sin PII; sin crear filas. |
| FR-INV-07 | Cuando un administrador cambie el rol de un miembro, el sistema deberá actualizar la membresía y auditar el cambio (rol anterior y nuevo). | Efecto en el siguiente request; las sesiones existentes no necesitan reiniciarse (los permisos se resuelven por request). |
| FR-INV-08 | Cuando un administrador suspenda o reactive a un miembro, el sistema deberá cambiar `membership.status` y auditarlo. | Un miembro suspendido recibe 404/403 en el tenant; sus sesiones no se borran pero no dan acceso (comprobado). |
| FR-INV-09 | El sistema no deberá permitir que el último Owner activo de un tenant se degrade, suspenda o retire. | Error `PRECONDITION_FAILED`; test con un único Owner. |
| FR-INV-10 | El sistema no deberá permitir conceder un rol con permisos que el solicitante no posea (sin escalada de privilegios; solo un Owner invita a Owner; OQ-024). | Test: Admin intenta invitar con rol Owner → `FORBIDDEN`. |
| FR-INV-11 | El sistema deberá mostrar la gestión solo a quien tenga `platform.users.manage`. | Entrada de nav y procedimientos tRPC con `permissionProcedure`; sin permiso → `FORBIDDEN`; otro tenant → 404/403. |

## 4. Requisitos no funcionales
- **NFR-INV-01 Aislamiento:** `hub.invitation` con RLS FORCE y filtro explícito `tenant_id` (rol de la app con BYPASSRLS); test cross-tenant que falle sin la política; `rls-check` actualizado.
- **NFR-INV-02 Seguridad:** sin tokens ni secretos nuevos; mensajes de error sin existencia de cuentas de otros tenants (anti-enumeración); límite de invitaciones pendientes por tenant (propuesto: 100) y de creación por minuto.
- **NFR-INV-03 Auditoría:** toda mutación escribe en `audit_log` en la misma transacción; sin email en payloads ni logs.
- **NFR-INV-04 i18n/a11y:** textos ES+EN por next-intl; formularios con etiquetas, errores `role=alert`, operable con teclado.
- **NFR-INV-05 Compatibilidad:** `AUTH_MODE=demo` no cambia; el script `provision-users` sigue disponible como vía de emergencia.

## 5. Casos límite
Email con mayúsculas o espacios; mismo email en dos tenants (dos invitaciones independientes); invitación aceptada a la vez desde dos pestañas; invitación y alta manual por `provision-users` a la vez; rol borrado entre invitar y aceptar (la aceptación falla cerrada); usuario ya existente con identidad Entra distinta (`already_linked`); caducidad exacta; reloj del servidor.

## 6. Seguridad y autorización
Permiso en backend (`platform.users.manage`), no solo en UI; regla anti-escalada (FR-INV-10); último Owner (FR-INV-09); `tid` permitido + `expected_entra_tid`; la invitación es una **autorización previa, no una credencial**: quien controle ese email en un directorio permitido puede aceptarla, por lo que `expected_entra_tid` es la mitigación de OQ-020 B. Revisión de seguridad del CTO obligatoria por tocar `decideSignIn`.

## 7. Estrategia de validación
TDD: planificación pura (reglas de FR-INV-02/03/09/10 y decisión de sign-in) con tests unitarios; integración con BD real (aceptación transaccional y concurrente, cross-tenant, RLS); tRPC con `permissionProcedure`; E2E Playwright del flujo invitar → revocar; verificación manual del login real cuando exista la app de Entra. `pnpm verify` completo.

## 8. Plan técnico (boceto, se detalla tras aprobar; ≤ 10 tareas)
1 Migración `hub_023_invitation` + RLS + test cross-tenant · 2 Zod + planificador puro + tests · 3 Repositorio `@hub/db` + audit · 4 Cambio de `decideSignIn`/aceptación transaccional · 5 Router tRPC · 6 UI invitar/lista/revocar · 7 UI cambiar rol/suspender/reactivar + último Owner · 8 i18n y a11y · 9 E2E · 10 Documentación (ADR-007, 0003-data-model, AGENTS.md, runbook, CTO-GUIDE).

## 9. Decisiones
Resueltas: OQ-021..OQ-025 (ver 2.1). Sin decisiones abiertas para esta spec; la entrega por correo y el editor de roles quedan fuera de alcance.
