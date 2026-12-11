# Plan técnico — T-1053 (Fase C de T-0105): login Entra ID y `getSession()` real

**Estado:** EN EJECUCIÓN desde 2026-12-11 (propietario: "Empieza T-1053 con el plan"; OQ-018/OQ-019 resueltas con la opción A). Revisión del CTO de seguridad: **pendiente** antes de la Fase D.
**Spec de referencia:** `specs/0009-real-auth.md` (APPROVED, CTO, 2026-07-16) · **ADR:** `specs/adr/ADR-006-real-auth-authjs-entra.md`
**Fecha del plan:** 2026-12-07 · **Rama de trabajo:** `ccr-f9386f64-1bc2wv`

> Etiquetas: **Verified** = comprobado en el repo o en el proyecto vivo hoy · **Pending** = por hacer · **Unknown** = no comprobable desde esta sesión.

---

## 1. Estado de partida

| Elemento | Estado | Etiqueta |
|---|---|---|
| Spec 0009 y ADR-006 | APPROVED / Accepted | **Verified** |
| `hub.user` con `provider`, `provider_account_id` y unique `(provider, provider_account_id)` | Presente en el proyecto vivo | **Verified** (volcado 2026-12-06) |
| `hub.session` y `hub.account` (RLS ENABLE+FORCE, política `service_role_only`) | Presentes en el proyecto vivo | **Verified** |
| Migración `012_real_auth` en `supabase/migrations/` | Ausente hasta el commit `5f0c281`; ahora existe como `hub_012_real_auth.sql` | **Verified** |
| `hub.user.auth_user_id` con índice único parcial | Origen: link con Supabase Auth, commit `816e484` (`hub_013`). ADR-006 no lo menciona | **Verified** (ver R3) |
| Cadena de migraciones `hub_013`..`hub_019` | En la rama remota `origin/feat/production-completion-20260922`, no en esta rama | **Verified** |
| `next-auth` / Auth.js en `package.json` | No instalado | **Verified** |
| Variables de Entra ID / `AUTH_SECRET` en `.env.example` | No definidas | **Verified** |
| `getSession()` devuelve `['*']` y `actorId: 'demo-user'` | Sigue igual | **Verified** (`apps/web/src/lib/auth.ts`) |
| Versión Auth.js disponible | `5.0.0-beta.32` (tag `beta`). `latest` es la v4 (4.24.15) | **Verified** (npm, hoy) |

**Conclusión:** el modelo de datos ya está en vivo; falta **versionarlo en el repo**, instalar Auth.js, construir el flujo de login y reescribir el seam.

---

## 2. Decisiones y prerrequisitos

### 2.1 Prerrequisitos (bloquean la ejecución, no el plan)
1. **App registration en Microsoft Entra ID** (multi-tenant, `common`), creada por el propietario. Necesitamos: client ID y secreto. El secreto se introduce con `request_credential` o en el entorno, nunca en el chat ni en el repo.
2. **`AUTH_SECRET`** generado por el propietario o en el entorno de despliegue.
3. **Revisión del CTO** de este plan y de la migración de la tarea 1 (regla del proyecto para código de seguridad crítica).
4. **Decisión sobre la versión beta de Auth.js.** Propuesta: fijar `next-auth@5.0.0-beta.32` (versión exacta, sin rango) y documentar el riesgo (R1).

### 2.2 Decisiones técnicas que propongo (sin cambio de spec)
- **Adaptador:** ~~`@auth/drizzle-adapter`~~ → **adaptador propio mínimo** (`lib/auth-hub-adapter.ts`, cambio respecto al plan, 2026-12-11): `hub.user` no tiene `emailVerified` ni `image` y OQ-018 A prohíbe el alta y el enlace automáticos que hace ese adaptador. No duplica lógica OIDC (Auth.js sigue haciéndola); solo persistencia. Dependencia retirada. **Punto 2 de §7 a confirmar por el CTO.**
- **Estrategia de sesión:** `database` (sesión persistida en `hub.session`), tal como exige el ADR-006 §4. No JWT.
- **Validación del issuer multi-tenant:** con `common`, el `iss` contiene el tenant ID del cliente. Hay que validar el `iss` contra el `tid` del token, no contra una lista fija. Es el punto más delicado del flujo (R2).
- **Versión de Next:** se mantiene `next@15.5.x`. No se migra a 16 en esta tarea.

---

## 3. Arquitectura afectada

```mermaid
flowchart LR
  B[Navegador] -->|/api/auth/*| AJS[Auth.js route handler]
  AJS -->|OIDC| ENTRA[(Microsoft Entra ID)]
  AJS --> ADP[Adaptador Drizzle]
  ADP --> S[(hub.session)]
  ADP --> A[(hub.account)]
  ADP --> U[(hub.user)]
  B -->|tRPC + tenantSlug| CTX[server/context.ts]
  CTX --> GS[getSession]
  GS -->|cookie| S
  GS -->|user + tenantSlug| M[(hub.membership)]
  M --> R[(hub.role)]
  GS -->|permissions o deny-all| CTX
```

**Invariante de seguridad:** `permissions` solo sale de `hub.membership` del tenant pedido. Sin membresía, `[]`. Nunca `['*']`.

---

## 4. Tareas (máximo 10, una por cambio)

| # | Tarea | Entregable | Verificación |
|---|---|---|---|
| 1 | **Versionar la migración 012 desde el vivo** — **Hecho** (`supabase/migrations/hub_012_real_auth.sql`; verificado en PG17: aplicada tras simular el estado previo, huellas idénticas al vivo, reaplicación idempotente; `authenticated` 92 privilegios vs 100 en vivo, porque 012 omite los GRANT de `session`/`account`, revocado en `hub_022`, aplicado al vivo). PG16 pendiente. | `supabase/migrations/hub_012_real_auth.sql` idempotente (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) que refleje `hub.session`, `hub.account`, columnas `provider`/`provider_account_id` y su unique. No se aplica al vivo (ya está). | Aplicar sobre la base de prueba limpia (PG16 y PG17) y comparar huellas con el vivo, como en el baseline. |
| 2 | **Instalar Auth.js fijado** | `next-auth@5.0.0-beta.32` y `@auth/drizzle-adapter` en `apps/web`. Versión exacta en `package.json`. | `pnpm install --frozen-lockfile`, `typecheck` y `lint` en verde. |
| 3 | **Configuración validada con Zod** | `apps/web/src/lib/auth/config.ts`: lectura de `AUTH_SECRET`, `AUTH_MICROSOFT_ENTRA_ID_ID`, `AUTH_MICROSOFT_ENTRA_ID_SECRET`. Falla en el arranque si falta una variable. | Test unitario: variable ausente → error claro, sin valores en el mensaje. |
| 4 | **Route handler y login Entra ID** | **Hecho en código (2026-12-11), sin credenciales reales** — `app/api/auth/[...nextauth]/route.ts` (404 fuera de `AUTH_MODE=entra`), `app/login/page.tsx` (ES/EN), `lib/auth-handlers.ts`, `auth-hub-adapter.ts` (adaptador propio, ver nota), `auth-signin.ts` (OQ-018 A), `auth-entra.ts` (`iss`/`tid`). Humo HTTP real en `entra` con proveedor ficticio: login, `/api/auth/session` vía adaptador con hash, redirecciones. **Pendiente:** flujo OIDC completo contra Entra real, selector de tenant si hay >1 membresía, cierre de sesión. `app/api/auth/[...nextauth]/route.ts` y botón de inicio de sesión. Callback con validación de `iss`/`tid` (R2). | Test de integración con proveedor OIDC simulado. |
| 5 | **Reescritura de `getSession()`** | **Hecho (2026-12-11)** — `getSession()` async con `AUTH_MODE=demo|entra` (OQ-019 A), reglas puras en `lib/auth-session.ts`, consultas en `@hub/db` (`queries/auth.ts`). Resuelve sesión → `hub.user` → `hub.membership` del tenant pedido → `hub.role`. Deny-by-default. Mantiene el contrato `Session`. | Tests de la spec: login válido, sesión caducada → sin `['*']`, usuario sin membresías → `[]`, usuario sin `role_id` → `[]`. |
| 6 | **Rechazo cross-tenant en procedimientos** | **Hecho (2026-12-11)** — `permissionProcedure` resuelve la sesión para el `tenantSlug` del input cuando el contexto trae `sessionFor`; ruta del Copilot protegida. Test `auth-cross-tenant.integration.test.ts` (9 casos, BD real). Un usuario con membresía solo en A llamando con `tenantSlug: B` recibe `FORBIDDEN`/`NOT_FOUND`, con o sin cabecera. | Test de procedimiento real (ITSM y CRM), en la línea de `crm-cross-tenant.integration.test.ts`. |
| 7 | **Repuntar `actorId` y `created_by`** | **Hecho (2026-12-11)** — en `entra` `ctx.actorId` es el `user.id`; `demo-user` solo queda en el seam del modo demo (`auth-session.ts`). Todas las escrituras usan `user.id` real, no `'demo-user'`. `grep` de `demo-user` debe dar 0 resultados fuera de tests. | Búsqueda en el repo y tests de auditoría. |
| 8 | **Documentación** | **Hecho en el repo (2026-12-11):** `specs/adr/ADR-006` (enmiendas A1–A6), `0003-data-model.md`, `MEMORY.md`, OQ-018/019/020 resueltas y nota en OQ-012. OQ-012 y OQ-017 **siguen OPEN** hasta la Fase D (producción corre en `demo`). | Revisión del CTO: **pendiente**. |

**Fuera de este plan (Fase D, T-1054):** cutover, retirada de `ACCESS_KEY` y plan de rollback. Solo tras confirmación explícita del CTO.

---

## 5. Pruebas

- **Unitarias:** `getSession()` con sesiones válidas, caducadas, sin membresía y sin rol.
- **Integración (BD):** rechazo cross-tenant a nivel de repositorio y de procedimiento, sobre base efímera (PG16 y PG17, ya validados con el baseline).
- **RLS:** `rls-check` debe pasar con `hub.session` y `hub.account` documentadas como no `@tenant`.
- **E2E:** login real contra Entra ID de prueba. **Pending**: requiere una cuenta de prueba del propietario. Sin ella, solo se prueba el flujo con proveedor simulado.
- **Regresión:** suite completa (`pnpm verify`) en verde; los 21 E2E CRM siguen pasando.

---

## 6. Riesgos

| ID | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R1 | Auth.js v5 sigue en beta | Alto | Versión exacta, revisión de cambios antes de actualizar, adaptador aislado detrás del seam. |
| R2 | Validación de `iss` en multi-tenant (`common`) | Alto (aceptar tokens de tenants ajenos) | Validar `iss` contra `tid` del token y rechazar cualquier `tid` sin membresía. Prueba específica con dos tenants Entra simulados. **2026-12-11 (OQ-020 A):** además, lista de tenants Entra permitidos (`AUTH_ALLOWED_ENTRA_TENANTS`), obligatoria y fail-closed, en cada login. |
| R3 | `hub.user.auth_user_id` viene del link con Supabase Auth (`hub_013`, commit `816e484`), que ADR-006 rechaza | Medio | Decisión del CTO (§7, punto 3): eliminarlo o documentarlo. `hub_012` lo redeclara solo para reproducir el vivo. |
| R7 | `hub.session.session_token` sin hash en la base. La spec 0009 pide "unique, hashed" | Alto si se guarda en claro | Decidir: hashear en un wrapper del adaptador (§7, punto 6) o enmendar la spec. |
| R8 | Reproducir desde `supabase/migrations/` solo no funciona: faltan `hub_013`..`hub_019` y las migraciones que crean `hub."user"` | Medio | Reproducir desde `supabase/baseline/hub_structure.sql`. Unificar la cadena de migraciones es una tarea aparte. |
| R4 | Corte que deje sin acceso a todos | Alto | Fase D y rollback, sin ejecución sin el CTO. |
| R5 | Secreto de Entra en logs | Alto | Config con Zod sin volcar valores; `logs` sin tokens. Revisión en la tarea 3. |
| R6 | Cambios en `getSession()` sin cambiar llamadores | Medio | Contrato `Session` intacto; tests de contrato. |

---

## 7. Puntos para la revisión del CTO

1. ¿Aprueba fijar `next-auth@5.0.0-beta.32` pese a estar en beta (R1)?
2. ¿Aprueba el adaptador `@auth/drizzle-adapter` frente a un adaptador propio?
3. ¿Qué origen tiene `hub.user.auth_user_id` (R3)?
4. ¿Confirma la estrategia de validación de `iss`/`tid` (R2)?
5. ¿Autoriza crear la migración 012 desde el vivo como paso de reconciliación del repo? (Ya creada en `5f0c281`; pendiente de su aprobación para uso en producción).
6. **Decidido (propietario, 2026-12-07):** `session_token` se hashea en un wrapper del adaptador; el valor en claro nunca llega a `hub.session`. Cierra el riesgo R7 en cuanto se implemente en la tarea 2.
7. **Resuelto:** `hub_022` aprobado por el propietario y aplicado al vivo (2026-12-07). Verificado: `authenticated` 100 → 92, sin acceso a `session`/`account`, `itsm_ticket` intacto, 25 políticas.

---

## 8. Qué no se hace sin autorización

- Aplicar migraciones nuevas al proyecto vivo.
- Cambiar la autenticación en producción (Fase D).
- Usar credenciales de Entra ID reales sin que el propietario las proporcione.
