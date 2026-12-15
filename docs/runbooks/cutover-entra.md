# Plan de cutover y rollback a `AUTH_MODE=entra` (T-1054, Fase D)

**Estado: ejecutado el 2026-12-15 por orden expresa del propietario; verificación parcial (ver `docs/qa/T-1054-cutover.md`); revisión de seguridad del CTO (P1) Pending.** Texto original: **Proposed.** Redactado el 2026-12-13 y actualizado el 2026-12-14 con lo verificado en previews (ver §8). **No se ha ejecutado nada en producción** y **no se ejecuta sin confirmación explícita del CTO/propietario** (spec `0009-real-auth.md`, ADR-006, `docs/plans/T-1053-auth-plan.md` §Fase D).
Etiquetas: **Verified** (comprobado en el repo hoy) · **Proposed** · **Pending** · **Unknown**.

Documentos relacionados: `docs/runbooks/entra-login-setup.md` (registro de Entra, preflight, checklist de login real) y `docs/CTO-GUIDE.md`.

## 1. Qué cambia y qué no

- **Verified:** `AUTH_MODE` por defecto es `demo`: `getSession()` devuelve el owner demo con `['*']` para cualquiera que pase el gate (`apps/web/src/lib/auth.ts`). Con `entra` resuelve cookie → `hub.session` → `hub.membership` → permisos del rol, con denegación por defecto (`[]`).
- **Verified:** el gate de acceso (`apps/web/src/middleware.ts`) es **independiente de `AUTH_MODE`**. Falla cerrado si `ACCESS_KEY` no está definida, y su matcher solo excluye `gate`, `api/gate`, `api/cron`, `api/health` y estáticos. Por tanto `/login` y `/api/auth/*` **quedan detrás del gate**.
- **Verified:** la cookie del gate es `sameSite: 'lax'` (`api/gate/route.ts`), de modo que viaja en la redirección GET de vuelta desde Microsoft. Con el gate activo el flujo no se rompe, pero **cada usuario necesita la clave del gate además de su cuenta Microsoft**. **Verified** 2026-12-14: en un navegador real (Playwright) sobre un preview con `AUTH_MODE=entra`, el flujo gate → `/login` → Microsoft → callback funcionó con la cookie del gate.
- **Consecuencia (decisión OQ-039 = A, 2026-12-13):** quitar `ACCESS_KEY` sin tocar el middleware **bloquea a todos** (falla cerrado). Retirar el gate exige un cambio de código y una tarea propia. Este plan **mantiene el gate** durante el cutover (defensa en profundidad, `0009` línea 112).

## 2. Precondiciones (todas deben cumplirse; ninguna se da por hecha)

| # | Condición | Estado |
|---|---|---|
| P1 | Revisión de seguridad del CTO de ADR-006 y del código de auth (`auth-*.ts`, `packages/db/src/queries/auth.ts`, `server/trpc.ts`) | **Pending** |
| P2 | App registrada en Entra según `entra-login-setup.md` §1, con la fecha de caducidad del secreto anotada | **Verified** indirectamente 2026-12-14: el login real funciona en previews con esa app. Redirect URI de producción y caducidad del secreto: **Pending** de confirmar |
| P3 | Variables en Vercel (Production): `AUTH_SECRET` (≥ 32), `AUTH_URL` (producción; hoy el valor de Preview apunta a un único preview, por eso otras ramas redirigen mal desde Microsoft), `AUTH_MICROSOFT_ENTRA_ID_ID`, `AUTH_MICROSOFT_ENTRA_ID_SECRET`, `AUTH_ALLOWED_ENTRA_TENANTS`. Sin comillas, espacios ni saltos de línea finales (incidentes previos con `CRON_SECRET` y `ANTHROPIC_API_KEY`) | **Pending** |
| P4 | `pnpm --filter @hub/web auth:preflight` termina en «Pre-flight passed» con la configuración real | **Pending** |
| P5 | Checklist de login real (`entra-login-setup.md` §4) superada en local o preview, con evidencias en `docs/qa/` | **Parcial** 2026-12-14, en preview: login real de un usuario invitado (Owner) hasta su dashboard, aceptación de invitación auditada (`iam.invitation.accept`) y rechazo de un usuario sin `mail` (`MissingEmail`, sin fila en `hub.user`). **Pending:** cierre de sesión, tenant ajeno y logs sin PII sobre Entra real; evidencias formales en `docs/qa/` |
| P6 | Al menos un Owner real existe (`hub.user` + membership activa). Vía `provision-users` con aprobación expresa | **Verified** 2026-12-13: `admin@vidalrenaolaboutlook.onmicrosoft.com` → `novatech-msp`/Owner, activo, 1 auditoría `iam.membership.provision` (ver `docs/qa/provision-2026-12-13.md`). Estado de enlace a Entra a día de hoy: **Unknown**. Nota: `admin@` solo admite passkey (no se pudo usar para pruebas automáticas) |
| P7 | Migraciones `hub_012`, `hub_022`, `hub_023`, `hub_024` presentes en la BD de producción | **Verified** 2026-12-13 (solo lectura): existen `hub.session`, `hub.account`, `hub.invitation`, `hub.org_setting` y las columnas `provider`/`provider_account_id` en `hub.user` |
| P8 | `pnpm verify` completo en verde sobre PostgreSQL (incluye `rls-check`) en el commit a desplegar | **Verified** 2026-12-13 en PG16 desechable sobre `9cb940b` (`pnpm verify` exit 0, E2E demo y entra en verde; ver `docs/qa/verify-2026-12-13.md`); PG17 y CI **Unknown** |
| P9 | Decisión sobre `ACCESS_KEY` (OQ-039) y sobre `hub.user.auth_user_id` (R3) | OQ-039 **RESOLVED A** (2026-12-13); R3 **Pending** |
| P10 | Ventana acordada y una persona con acceso a Vercel disponible para el rollback | **Pending** |
| P11 | Conectividad de producción y previews con la base de datos; `/api/health/cron` en 200 y heartbeat reciente | Producción: **Verified** 2026-12-14, `main` @ `3c948fb` desplegado, READY, páginas principales en 200. Previews: el login real funcionó en 2026-12-14, así que la conexión es válida (causa de I-2: **Unknown**). `/api/health/cron` y heartbeat tras `3c948fb`: **Unknown**, comprobar antes del cutover |

## 3. Procedimiento de cutover (**Proposed**)

1. **Congelar:** confirmar P1–P10 por escrito. Anotar el deployment de producción actual (id y commit) como punto de retorno.
2. **Desplegar el código** (push a `main`, despliegue automático, ver RUNBOOK «Deployments») **con `AUTH_MODE` sin definir o `demo`**. Comprobar que producción sigue igual: gate → 401 sin clave, `/api/health/cron` 200.
3. **Verificar en el despliegue ya hecho, aún en demo:** en `AUTH_MODE=demo` `/login` devuelve 404 **por diseño** (**Verified** en producción 2026-12-14), así que este paso no se puede comprobar en producción. El botón de Microsoft ya se verificó en previews con `AUTH_MODE=entra`; comprobar solo que producción sigue igual.
4. **Cambiar `AUTH_MODE=entra`** en Vercel (Production) y **redesplegar** (los cambios de variables requieren redespliegue, ver RUNBOOK «Access gate → Rotate»).
5. **Smoke test inmediato** con un Owner real (checklist `entra-login-setup.md` §4, abreviada):
   - Login → aterriza en su tenant; `hub.session` tiene 1 fila con token hasheado (64 caracteres).
   - Petición a un tenant ajeno → 404 (páginas) / 403 (tRPC).
   - Usuario sin `hub.user` → rechazado (`unknown_user`), sin fila creada.
   - Cierre de sesión borra la fila y la cookie antigua deja de valer.
   - `/api/health/cron` y la ejecución del cron siguen en 200 (HMAC, no dependen de `AUTH_MODE`; **Unknown** hasta comprobar tras el cambio).
   - Ningún secreto, token ni email en los logs.
6. **Criterio de éxito:** todos los puntos del paso 5 en verde y evidencias guardadas en `docs/qa/T-1054-cutover.md`. Solo entonces se registra T-1054 como ejecutada en `specs/0005-tasks.md`.
7. **Observación:** vigilar logs (`traceId`, motivos de rechazo) durante la ventana acordada. **Unknown:** el umbral de tiempo lo fija el CTO.

## 4. Criterios de rollback inmediato

Revertir sin esperar si ocurre **cualquiera** de estos:
- Un usuario autenticado ve datos de un tenant al que no pertenece (P0 de seguridad).
- Ningún Owner puede iniciar sesión tras el paso 5.
- Errores 5xx sostenidos en rutas autenticadas atribuibles a auth.
- Se detecta un secreto o token en logs.

## 5. Rollback (**Proposed**)

**Rollback A — por variable (preferido, reversible, sin tocar datos):**
1. En Vercel (Production) poner `AUTH_MODE=demo` (o eliminar la variable; el valor por defecto es `demo`).
2. Redesplegar.
3. Comprobar: gate → 401 sin clave; con clave la app responde; `/api/health/cron` 200.

**Rollback B — volver al deployment anterior:** en el plan Hobby, Vercel solo permite el *rollback* al despliegue de producción inmediatamente anterior (**Verified**: 402 el 2026-12-13); para otro hay que usar *promote*. Anotar el deployment del paso 1 y confirmar que es elegible. **Unknown:** si las variables del deployment anterior se conservan tal cual.

**Efectos y advertencias (Verified en código, salvo lo indicado):**
- Al volver a `demo`, `getSession()` **vuelve a conceder `['*']` a quien pase el gate**. La exposición confirmada en la Fase A (`0009`) reaparece: la protección es solo `ACCESS_KEY`. Rotar `ACCESS_KEY` si hubo dudas sobre su difusión (RUNBOOK «Access gate → Rotate»).
- Las filas de `hub.session` **no se borran** con el rollback; en modo `demo` no se leen. Caducan (`maxAge` 8 h). Borrarlas es una operación sobre datos de producción y requiere aprobación expresa.
- Las membresías creadas por `provision-users` o por aceptación de invitaciones **permanecen**; son aditivas y no se deshacen con el rollback.
- Las migraciones (`hub_012`, `hub_023`, `hub_024`) **no se revierten**: son aditivas y el código en modo `demo` no depende de ellas. **Unknown:** no se ha probado el modo `demo` contra el código final en producción tras aplicarlas.

## 6. Decisiones que necesita el CTO

1. Aprobar o rechazar P1 (revisión de seguridad) y fijar la ventana (P10).
2. ~~OQ-039~~ — resuelta: se mantiene `ACCESS_KEY` durante el cutover; retirada en T-1056. El CTO puede reabrirla en la revisión.
3. R3 — conservar o eliminar `hub.user.auth_user_id`.
4. Lista real de primeros usuarios (email, tenant, rol) fuera del repo, y aprobación de `provision-users` contra `focgfmhgfmhmcbywwsej`.

## 7. Fuera de este documento
Retirada del gate (T-1056: requiere spec, código y tests), caducidad de invitaciones y límites (OQ-026), validación en PG17 y CI.

## 8. Cambios respecto a la versión del 2026-12-13
- Estado de producción: ya no se despliega una rama divergente; producción corre `main` (I-1 resuelta). El histórico de aquellas incidencias queda en `docs/qa/audit-2026-12-13.md`.
- Login real verificado en previews (P5 parcial) y fallo de usuarios sin `mail` corregido (OQ-040, `missing_email` con mensaje explícito).
- Ver `docs/qa/dependabot-2026-12-13.md` para vulnerabilidades de dependencias que conviene revisar antes del cutover (`xlsx` sin parche en npm).
