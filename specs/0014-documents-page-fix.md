# 0014 — Corrección de la página `/documents` (T-0606a)

**Status:** DRAFT — pendiente de aprobación del propietario (OQ-034). No se implementa hasta aprobar spec y plan (`docs/plans/T-0606a-documents-fix-plan.md`). Origen: OQ-033 A (tarea aparte, prioridad alta).
**Etiquetas:** Verified = comprobado en el repo/log hoy · Proposed · Pending · Unknown.

## 1. Contexto y evidencia
| ID | Hallazgo | Estado |
|---|---|---|
| F-1 | **`/documents` responde 500** en local (`AUTH_MODE=demo`, build de producción): «No QueryClient set, use QueryClientProvider to set one» (`app/[tenantSlug]/documents/page`). Causa: `UploadPanel` y `DocumentRow` (componentes cliente) llaman a `useMutation(trpc.document.*.mutationOptions())` y la página no se envuelve en `TrpcProvider`, a diferencia de las demás páginas con tRPC en cliente | **Verified** (log de Next + lectura del código; `git log` muestra que los componentes y la página nacieron juntos en `e511cf1`, 2026-07-15, y no cambiaron después) |
| F-2 | Las otras 17 componentes cliente que importan `@/lib/trpc/client` están en páginas que sí tienen `TrpcProvider`; las 24 rutas auditadas devolvieron 200 salvo `/documents` | **Verified** (grep + auditoría de T-0802a) |
| F-3 | `specs/0005-tasks.md` T-0606 declara «prod E2E verified 2026-07-15: all 4 file types uploaded via signed URL». No sé si esa verificación pasó por la UI o llamó al router directamente. Si pasó por la UI, algo difiere entre aquel entorno y este | **Unknown** (no he visto la evidencia; no he tocado producción) |
| F-4 | **La página no comprueba `docs.view`:** solo hay `getSession` en el layout (autenticado + miembro). Cualquier miembro del tenant que abra la URL ve nombre, tipo, tamaño, estado y `extracted` (resumen y entidades) de los documentos. El router sí exige `docs.view`/`docs.manage`; la página consulta `listDocuments` directamente | **Verified** (lectura: la página no usa `getSession` ni `hasPermission`) — la corrección F-1 hará visible el problema, que hoy queda oculto por el 500 |
| F-5 | Con la página funcionando, la subida real necesita almacenamiento (URL firmada); en local no hay Supabase Storage | **Unknown** (se verificará hasta donde permita el entorno; ver estrategia) |

## 2. Alcance
**En alcance:** que `/documents` renderice (200) para quien tiene `docs.view`; comprobación de permiso en la página (según OQ-034); pruebas que impidan la regresión (E2E y guarda estática de `TrpcProvider`); documentación. **Fuera de alcance:** cambios en el router `document`, en el flujo de subida/extracción, en el almacenamiento, rediseño, contraste de la página (queda en T-0802).

## 3. Requisitos (EARS)
| ID | Requisito | Criterios de aceptación |
|---|---|---|
| FR-DOCFIX-01 | Cuando un miembro con `docs.view` abra `/documents`, el sistema deberá mostrar la página con título, panel de subida y lista (o estado vacío). | HTTP 200, `h1` visible, sin `role=alert` en la carga, ES y EN; sin errores en el log del servidor |
| FR-DOCFIX-02 | Si el miembro no tiene `docs.view`, el sistema no deberá mostrar ni consultar documentos (según OQ-034 A). | Mensaje de «sin acceso» (`NoAccess`), sin lista; **no se llama** a `listDocuments`; probado con sesión real (`AUTH_MODE=entra`) de un Viewer sin `docs.view` |
| FR-DOCFIX-03 | El sistema deberá ocultar los controles de subida a quien tenga `docs.view` pero no `docs.manage`. | El panel de subida no se renderiza; el router sigue exigiendo `docs.manage` |
| FR-DOCFIX-04 | El sistema no deberá permitir que una página renderice un componente cliente con tRPC sin `TrpcProvider`. | Test estático: toda `page.tsx` que importe un componente que use `@/lib/trpc/client` contiene `TrpcProvider`; falla hoy sobre `/documents` (mutación comprobada) |
| NFR-DOCFIX-01 | La corrección no cambia el router, el esquema ni los textos existentes (salvo claves de acceso necesarias en ES/EN). | `pnpm verify` y Playwright completos en verde |

## 4. Casos límite
Tenant sin módulo `documents` activo (la ruta existe igualmente: **Unknown** si debe responder 404); lista vacía; documentos con `extracted` nulo; usuario con `docs.view` sin `docs.manage`; `AUTH_MODE=demo` (permisos `*`); tenant ajeno → 404 (layout, ya cubierto).

## 5. Estrategia de validación (TDD)
1. Rojo primero: E2E Playwright `documents.spec.ts` (demo, ES/EN: 200 + `h1`) y la guarda estática de `TrpcProvider`; ambos deben fallar hoy.
2. Corrección: `TrpcProvider` + comprobación de permisos con el mismo patrón que `admin/users`.
3. E2E con sesiones reales (`AUTH_MODE=entra`, tenants desechables): Viewer sin `docs.view` → sin acceso y sin lista; usuario con solo `docs.view` → lista sin panel de subida; Owner → panel de subida.
4. La subida real contra almacenamiento queda **sin verificar** en local salvo que el entorno lo permita (F-5); no se declarará validada.
5. `pnpm typecheck`, `lint`, `verify`; axe sobre `/documents` (ahora sí auditable) y corrección solo de lo que sea trivial; el resto se registra.
