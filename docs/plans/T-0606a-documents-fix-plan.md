# Plan técnico — T-0606a: corregir `/documents`

**Estado:** APROBADO por el propietario (2026-12-12; OQ-034 A). Tareas 1–5 hechas (implementado y verificado en local; evidencia en `docs/qa/T-0606a-documents.md`). Spec: `specs/0014-documents-page-fix.md`.
**Etiquetas:** Verified · Proposed · Pending · Unknown.

## 1. Estado de partida (Verified)
- `documents/page.tsx` (servidor) renderiza `UploadPanel` y `DocumentRow` (cliente, `useMutation` de tRPC) sin `TrpcProvider` → 500. Sin `getSession`/`hasPermission` en la página.
- Patrón de referencia: `admin/users/page.tsx` (comprueba permiso con `getSession` + `NoAccess` y envuelve en `TrpcProvider`).
- Router `document`: `list/get/downloadUrl/allowedTypes` = `docs.view`; `createUploadUrl/confirmUpload/reprocess` = `docs.manage` (no se toca).
- Playwright ya tiene convenciones demo (`E2E_DATABASE`, `E2E_ACCESS_KEY`) y entra (`invitations-permissions.spec.ts`).

## 2. Arquitectura afectada
`apps/web/src/app/app/[tenantSlug]/documents/page.tsx`; tests nuevos; claves i18n de acceso si no existen (`common.no_access` ya existe). Sin base de datos, API ni dependencias.

## 3. Tareas (5; ≤ 10)
| # | Tarea | Notas |
|---|---|---|
| 1 | **Rojo:** `e2e/documents.spec.ts` (demo, ES/EN: 200 y `h1`) y guarda estática `lib/trpc-provider-guard.test.ts` | Deben fallar hoy; registrar la salida |
| 2 | **Corrección:** `TrpcProvider` en la página; comprobar `docs.view` (`NoAccess`) y `docs.manage` (sin panel de subida) antes de consultar | Mismo patrón que `admin/users` |
| 3 | **E2E con sesiones reales** (`AUTH_MODE=entra`): Viewer sin `docs.view`, solo `docs.view`, Owner | Spec `documents-permissions.spec.ts`, tenants desechables |
| 4 | **Validación:** axe sobre `/documents` (ES/EN, 1280/390); `pnpm typecheck`, `lint`, `verify`; Playwright completo; subida real solo si el entorno lo permite (si no, **Unknown**) | |
| 5 | **Documentación:** MEMORY, `0005-tasks.md` (T-0606a), CTO-GUIDE si procede, `docs/qa/` | |

## 4. Riesgos
- Añadir la comprobación de `docs.view` puede dejar sin acceso a usuarios que hoy (si el 500 no se da en su entorno) lo tendrían por URL: es el comportamiento correcto, pero conviene que lo sepas (OQ-034).
- La guarda estática es heurística (solo detecta importación directa de componentes con tRPC; no cadenas de componentes anidados).
- No puedo verificar producción ni la subida contra almacenamiento real.

## 5. Fuera de plan
Router `document`, extracción/indexado, almacenamiento, contraste de `/documents` salvo lo trivial que muestre axe.
