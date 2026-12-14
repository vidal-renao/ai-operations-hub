# Guía del CTO — pendientes y decisiones

Actualizada: 2026-12-11 · Fuente de estado: `MEMORY.md`, `specs/OPEN-QUESTIONS.md`, `specs/0005-tasks.md` · Detalle técnico: `specs/adr/ADR-006-real-auth-authjs-entra.md`, `docs/runbooks/entra-login-setup.md`

Estado: T-1053 (Fase C) implementado tras `AUTH_MODE` (por defecto `demo`); producción sin cambios. Falta lo siguiente, en orden de dependencia. Etiquetas: **Pending** = por hacer · **Unknown** = no comprobado.

**A. Decisiones y aprobaciones (CTO / propietario)**
1. **Revisión de seguridad de auth** — ADR-006 (enmiendas A1–A8), `docs/plans/T-1053-auth-plan.md`, código en `apps/web/src/lib/auth-*.ts`, `packages/db/src/queries/auth.ts`, `server/trpc.ts`. Es trabajo security-critical: sin esta revisión no se pasa a producción — **Pending**
2. **R3:** conservar o eliminar `hub.user.auth_user_id` (sin uso; ADR-006) — **Pending**
3. **(Parcialmente hecho 2026-12-13)** primer Owner `admin@vidalrenaolaboutlook.onmicrosoft.com` → `novatech-msp`/Owner creado con autorización del propietario (`docs/qa/provision-2026-12-13.md`). **Pending:** resto de usuarios reales. Original: **Aprobar la ejecución de `provision-users` contra el Supabase compartido** (`focgfmhgfmhmcbywwsej`), con la lista real de primeros usuarios (email, tenant, rol) que aporta el propietario. Hasta entonces solo se ha probado en PG16 efímero — **Pending**
4. **Cutover T-1054 (`AUTH_MODE=entra` en producción):** requiere confirmación explícita y un plan de vuelta atrás (poner `AUTH_MODE=demo` y redesplegar). Su ejecución cierra OQ-012 y OQ-017 — **Pending**
5. **OQ-026** caducidad (14 días) y límites (100 pendientes, 10/min) de invitaciones, provisionales · **OQ-005** plazo de retención de datos CRM · **OQ-006** rol por defecto con `crm.record.manage` · **OQ-013** sanear `INTERNAL_SERVER_ERROR` en tRPC · **OQ-015** índices únicos de clave natural en CRM — **Pending** (`specs/OPEN-QUESTIONS.md`)
6. **T-0701a (invitaciones):** OQ-021..OQ-025 resueltas (2026-12-11, recomendaciones A/C/A/A/A); spec `0011` APPROVED. Plan aprobado y tareas 1–10 implementadas y verificadas en local (ADR-007, `specs/adr/ADR-007-user-invitations.md`). **Pendiente:** revisar la migración `hub_023`, el cambio de `decideSignIn` + `invitation-accept.ts` (tarea 4) y la UI/router, (`hub_023` ya se aplicó al Supabase compartido el 2026-12-12 con aprobación expresa; verificado el esquema, RLS y grants); sin esa migración la página `admin/users` fallaría en producción (consulta `hub.invitation`) — **Pending**. Probar la aceptación con Entra real — **Pending**. Contraste del shell (barra lateral y pie): corregido — **Verified** en local
7. **T-0701b (editor de roles):** OQ-027..OQ-031 resueltas (2026-12-11, A/A/A/A/B); spec `0012` APPROVED, plan aprobado, tareas 1–9 implementadas y verificadas en local (ADR-008, `specs/adr/ADR-008-role-editor.md`); sin migración. **Pendiente:** revisión de seguridad del CTO de las reglas de privilegio (`packages/db/src/roles/plan.ts`), del repositorio/router y de la UI; la aceptación en el login **no** se tocó. Decidir si el editor sigue dentro de `admin/users` o pasa a `admin/roles` — **Proposed**. Contraste del shell y foco de scroll en tablas: corregidos (ver MEMORY.md); quedan contrastes propios de dashboard, tickets, CRM y badge de agentes — **Pending**.
8. **T-0702a (ajustes de la organización):** spec `0015` APPROVED (OQ-035..038 → A/A/A/A); tareas 1–7 implementadas y verificadas en local (ADR-009, `specs/adr/ADR-009-org-settings.md`; QA en `docs/qa/T-0702a-settings.md`). **Pendiente:** revisar `hub_024`, el planificador `settings/plan.ts`, el repositorio/router y la UI; **orden de despliegue:** `hub_024` ya está aplicada al Supabase compartido (2026-12-12), así que la migración precede al código; el despliegue sigue sin autorizar — **Pending**. CI/PG17 y lector de pantalla — **Unknown**.
9. **OQ-020 opción B:** resuelta por OQ-023 A (solo `expected_entra_tid` opcional; `oid` no se pre-vincula; la clave de identidad sigue siendo el `sub`) — ADR-007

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
