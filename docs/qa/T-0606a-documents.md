# QA — T-0606a: corrección de `/documents`

**Fecha:** 2026-12-12 · **Entorno:** local, PG16 efímero; build de producción en `AUTH_MODE=demo` y `AUTH_MODE=entra`. No es producción ni el Supabase compartido.

## Rojo primero
- `lib/trpc-provider-guard.test.ts`: falló con exactamente un infractor, `documents/page.tsx` (los demás pasaban).
- `e2e/documents.spec.ts` (ES/EN): falló con `Expected: 200 / Received: 500`.

## Corrección
`documents/page.tsx`: `TrpcProvider`; `docs.view` obligatorio (si no, `NoAccess` con `platform.documents.forbidden`, sin consultar documentos); el panel de subida y «Reprocess» solo con `docs.manage` (`DocumentRow` recibe `canManage`). Router sin cambios. Extra: `admin/audit` paginación inactiva `slate-300`→`slate-600` (axe la marcó al haber más eventos) y regla `slate-300` en la guarda de contraste.

## Resultados
| Comprobación | Resultado |
|---|---|
| Guarda `TrpcProvider` | verde |
| `documents.spec.ts` (demo ES/EN) | 2 passed |
| `documents-permissions.spec.ts` (`entra`, sesiones reales) | 4 passed: sin `docs.view` → sin acceso, sin nombre ni resumen; solo `docs.view` → lista sin panel ni «Reprocess»; Owner → todo; Owner de otro tenant → 404 |
| Mutación (quitar el control de `docs.view`) | el test de acceso falla (detectada). El control de `docs.manage` no se mutó por separado: **Unknown** si su test lo detectaría (el modo serial paró tras el primer fallo) |
| Playwright demo completo | 67 passed, 15 skipped (los de `AUTH_MODE=entra` se ejecutan aparte) |
| axe 24 rutas (EN) con `/documents` ya renderizando | `/documents` 200 y 0 violaciones; `admin/audit` corregida |
| `pnpm typecheck` / `lint` / `verify` | exit 0; 70 archivos, 796 tests, 1 omitido |

## No cubierto (Unknown)
Subida real contra almacenamiento (sin Supabase Storage local); lista con documentos en estado `extracting` (clase `bg-ai-bg text-ai`, probable fallo de contraste); si producción sufre el 500 o si T-0606 «prod E2E» pasó por la UI; módulo `documents` desactivado (¿404?); lector de pantalla; E2E `entra` de otras suites no re-ejecutados.
