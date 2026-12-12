# Plan técnico — T-0802a: accesibilidad de las pantallas restantes

**Estado:** APROBADO por el propietario (2026-12-12; OQ-032 B, OQ-033 A). Tareas 1–6 hechas (implementado y verificado en local; evidencia en `docs/qa/T-0802a-contrast.md`). Spec: `specs/0013-a11y-remaining-screens.md`.
**Etiquetas:** Verified = medido hoy · Proposed · Pending · Unknown.

## 1. Estado de partida (Verified)
- Auditoría axe (scratchpad) de 24 rutas: solo `color-contrast` (F-1..F-4 de la spec). 52 usos de `text-hub-slate-400` en 24 archivos, 9 de `text-success`, 15 de `text-red-600`, 5 de `bg-ai`.
- Valores ya medidos: `slate-600` 6.27 (blanco) / 5.74 (#F4F5F7); `red-700` 5.93 sobre #F4F5F7; `green-800` (#166534) 6.0 sobre el fondo del badge; `green-700` sobre ese fondo solo 4.22 (**no sirve** para el badge).
- Sin dependencia de axe en el repositorio; no se añade.

## 2. Arquitectura afectada
Solo clases Tailwind en componentes y páginas de `apps/web/src` y, según OQ-032, un token en `design/tokens.json` (+ su uso en Tailwind). Sin cambios de base de datos, API, permisos ni textos.

## 3. Tareas (6; ≤ 10)
| # | Tarea | Notas |
|---|---|---|
| 1 | **Prueba de regresión primero (rojo):** test Vitest que recorre `apps/web/src/**/*.tsx` y falla con `text-hub-slate-400`, `text-success` y `text-red-600` salvo una lista blanca explícita con motivo (superficies oscuras: menú lateral) | TDD: debe fallar con el estado actual; comprobar la lista de fallos |
| 2 | **F-1:** sustituir `text-hub-slate-400` por `text-hub-slate-600` en fondos claros (24 archivos), revisando cada uso (los de superficie oscura pasan a la lista blanca, sin cambio) | Sin cambios de layout; revisión uso por uso |
| 3 | **F-2/F-3:** badges `text-success` → `text-green-800`; `text-red-600` → `text-red-700` | Mantener la palabra de estado en el badge |
| 4 | **F-4:** nuevo token `ai-strong` (OQ-032 B) en `design/tokens.json`/Tailwind y usarlo solo en los 5 botones con texto blanco | Valor candidato #6544F0 (5.77:1); confirmar midiendo |
| 5 | **Validación:** auditoría axe de 24 rutas × ES/EN × 1280/390 antes y después; Playwright completo (demo y entra); `pnpm typecheck`, `lint`, `verify`; capturas antes/después de dashboard y tickets | Mutación: reintroducir una clase prohibida debe hacer fallar la prueba de la tarea 1 |
| 6 | **Documentación:** MEMORY, CTO-GUIDE, `0005-tasks.md` (T-0802 parcial), `docs/qa/` con la evidencia | |

## 4. Riesgos
- Sustituir a ciegas `slate-400` rompería superficies oscuras → revisión uso por uso y lista blanca.
- Contraste de estados `hover`/`disabled` y de bordes/iconos no lo mide esta auditoría (**Unknown**).
- Capturas: comparación visual manual, no automatizada.

## 5. Fuera de plan
`/documents` 500 (OQ-033; recomendación: tarea aparte, alta prioridad). Auditoría WCAG 2.2 manual completa (T-0802). Lector de pantalla.
