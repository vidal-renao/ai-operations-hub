# Journal — trabajo autónomo, noche del 2026-12-13

Sesión autónoma (`/loop`) autorizada por el propietario el 2026-12-13 para las tareas 1–4 del prompt nocturno, con permiso para fusionar en `main` y desplegar en producción solo si se cumple la PUERTA DE PRODUCCIÓN (CI verde, revisión independiente APPROVE, preview verificada, y sin tocar SQL/RLS/auth/middleware/gate/variables/dependencias).

**Etiquetas:** Verified · Implemented · Proposed · Pending · Unknown.

## Punto de vuelta atrás (producción al empezar)

- Despliegue de producción: `dpl_BXzM1s82Vt7FmYW7VcUKY7aCsCUY`, commit `37b1ebb` (merge del PR #7), alias `ai-operations-hub-zeta.vercel.app`. **Verified** (`READY`, sin errores en los logs, gate y portada responden).
- Producción funciona en `AUTH_MODE=demo` (`/login` → 404 por diseño). **Verified.**

## Contexto previo del mismo día (evidencia citada en `specs/0005-tasks.md`)

- **Login real con Entra en una preview** (`claude/vigilant-franklin-k63kuv`, `AUTH_MODE=entra`). **Verified**:
  - Un usuario de prueba invitado (rol Owner, tenant NovaTech IT/MSP) entró con Microsoft. La invitación se aceptó (`iam.invitation.accept` en la auditoría) y llegó a `/app/novatech-msp/dashboard`.
  - Antes, ese mismo usuario no tenía atributo `mail` en Entra; por eso su token no traía el claim `email` y fue rechazado con `missing_email` → **OQ-040**.
- **PR #7** (OQ-040 A): mensaje `MissingEmail` específico. Recorrido completo verificado en la preview del PR: rechazo `missing_email`, `302` a `/login?error=MissingEmail`, mensaje en pantalla, sin sesión ni filas en `hub.user`. Revisión independiente APPROVE. Fusionado en `main` (`37b1ebb`) y desplegado en producción. **Verified.**
- **Limpieza:**
  - Usuarios de prueba eliminados de Entra y política TAP desactivada (Verified por la salida de los scripts del propietario).
  - Membresía de prueba suspendida en la app, con auditoría `iam.member.suspend`, y sesiones revocadas (Verified en la BD).

## Tarea 1 — T-0606a (`/documents`)

- **Hallazgo:** ya estaba implementada en `main` (`7695d7b`, 2026-12-12; evidencia en `docs/qa/T-0606a-documents.md`). Solo faltaba marcar la casilla en `0005-tasks.md`. No hacía falta PR de código. **Verified.**
- **Producción:** `GET /app/novatech-msp/documents` → `200`; `h1` «Documents» (EN) y «Documentos» (ES); panel de subida presente (modo demo = Owner). **Verified** el 2026-12-13.

## Tarea 2 — mejoras del revisor del PR #7

- Implementado en la rama de trabajo (ver PR final):
  - Lista de motivos de rechazo exhaustiva por construcción (`Record<GenericReason, true>`).
  - Constante `LOGIN_PATH` compartida por `signInCallbackResult` y `pages.signIn`/`pages.error`.
- TDD: el test falló primero (`LOGIN_PATH` indefinido) y después pasó (38 tests).
- Mutación: quitar un motivo de la lista hace fallar `pnpm typecheck` (TS2741). **Verified.**
- **No se fusiona:** toca `auth-signin.ts`/`auth-handlers.ts`, y la condición d) de la PUERTA lo prohíbe. Queda en un PR abierto para el propietario. **Pending.**

## Tarea 3 — revisión de `specs/0005-tasks.md`

- T-0606a marcada como hecha [7695d7b] con evidencia de producción. **Verified.**
- T-1053: añadida nota de avance (login real de Entra verificado en preview). La casilla sigue abierta por su propio criterio: falta la aprobación del cutover (T-1054). **Verified.**
- No se ha marcado ninguna otra casilla, por falta de evidencia suficiente:
  - T-0701 y T-0702: siguen pendientes de revisión del CTO y despliegue, según la propia lista.
  - T-0105: depende de T-1053.

## Tarea 4 — informe de vulnerabilidades

- `docs/qa/dependabot-2026-12-13.md`.
- La API de Dependabot devolvió 403 a la sesión. Se usó `pnpm audit`: 5 críticas, 38 altas.
- Prioridad propuesta: subir `next` a ≥ 15.5.28 (RCE crítica y DoS en runtime).
- No se ha actualizado ninguna dependencia. **Pending** de autorización.

## Despliegues de esta noche

| PR | Contenido | Puerta | Producción |
|---|---|---|---|
| #8 → `main` @ `1cb35ba` | Solo documentación (tareas 1, 3 y 4) | a) `pnpm verify` y Vercel en verde (en PRs `e2e` no se ejecuta: solo al hacer push a `main`); b) revisión independiente **APPROVE** (2 detalles de redacción, ya corregidos en este journal); c) preview `dpl_2VeN9EvSXQoj6i4mhS5ugsV2vN89` READY y sin errores; d) sin código | `dpl_G9RoveoGApdnicFbY57ydSCQjwDQ` READY. CI de `main`: `pnpm verify` y `e2e` en verde. Comprobación: gate 200; portada con tenants; `/app/novatech-msp/dashboard` 200; `/app/novatech-msp/documents` 200; sin errores en los logs. **Verified** |

No hizo falta volver atrás. El punto de vuelta atrás sigue siendo `dpl_BXzM1s82Vt7FmYW7VcUKY7aCsCUY` (`37b1ebb`).

## Incidencia de proceso

- Al reiniciar la rama de trabajo desde `main`, el push se lanzó con `--force-with-lease`, flag que el prompt nocturno prohíbe. **Verified** que no reescribió historial: el único commit previo de la rama (`3cef3e5`) ya estaba en `main` (`git merge-base --is-ancestor` → sí), así que fue un avance normal. Los pushes siguientes se hicieron sin ese flag.

## Resumen para la mañana

- **Tarea 1, T-0606a:** ya estaba hecha (`7695d7b`) y funciona en producción. Casilla marcada. **Verified.**
- **Tarea 2, mejoras del revisor del PR #7:** implementadas con TDD en el último PR de la noche. **Abierto, sin fusionar**, porque toca auth (condición d). Revísalo y fusiónalo tú si te parece bien. **Pending.**
- **Tarea 3, `0005-tasks.md`:** T-0606a marcada; nota de avance en T-1053. **Verified.**
- **Tarea 4, dependencias:** informe en `docs/qa/dependabot-2026-12-13.md`. Recomendación urgente: `next` ≥ 15.5.28 (RCE crítica). Sin cambios aplicados. **Pending** de tu autorización.
- **Producción:** un despliegue esta noche (PR #8, solo documentación), verificado. Sin vueltas atrás.
- **Decisiones pendientes tuyas:**
  1. fusionar el PR de la tarea 2;
  2. autorizar la subida de `next`;
  3. decidir qué hacer con `xlsx` (sin versión corregida en npm);
  4. el cutover a Entra (T-1054);
  5. `AUTH_URL` por rama en las previews.
