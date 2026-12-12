# 0013 — Accesibilidad de las pantallas restantes (T-0802a)

**Status:** APPROVED (propietario, 2026-12-12; OQ-032 B, OQ-033 A: `/documents` queda fuera de esta tarea). Plan: `docs/plans/T-0802a-a11y-plan.md`.
**Etiquetas:** Verified = medido hoy · Proposed · Pending · Unknown.

## 1. Contexto y evidencia
Tras corregir el shell y el foco de scroll en tablas (commit `08e57d0`), se auditó con axe-core (solo scratchpad; reglas `wcag2a/2aa/21aa/22aa` + `best-practice`) **24 rutas por idioma** del tenant demo `novatech-msp` (20 listados/formularios + hasta 4 detalles según la semilla), en EN a 1280 y 390 px, esperando `networkidle`. **Verified:** todas las violaciones restantes son `color-contrast`.

| ID | Hallazgo (Verified) | Ratio | Dónde |
|---|---|---|---|
| F-1 | `text-hub-slate-400` (#9AA1B2) sobre fondo claro | 2.58 (blanco) / 2.37 (#F4F5F7) | dashboard (5 tarjetas), tickets (id, prioridad Low, fechas), contactos/cuentas/deals (fecha), agentes nuevo (ayudas), workflows, copilot, detalle de ticket. **52 usos en 24 archivos .tsx**; no todos son defectos (en superficies oscuras es correcto) |
| F-2 | `text-success` (#1AB894) sobre `bg-success/10` | 2.12 | badges «Resolved/Won/...» (tickets, deals, detalle de contacto y cuenta). 9 usos |
| F-3 | `text-red-600` sobre #F4F5F7 | 4.42 | prioridad «Critical» (tickets). 15 usos en total |
| F-4 | Blanco sobre `bg-ai` (#7C5CFF) | 4.34 | botones «New agent» y «Create». 5 usos; requiere decidir OQ-032 |
| F-5 | `page-has-heading-one` intermitente en una auditoría anterior | — | **Verified:** no se reproduce con `networkidle` (0 casos en 24 rutas); era un efecto de medir antes de terminar el renderizado. No es un defecto |
| F-6 | `/documents` devuelve **500** en modo demo: «No QueryClient set, use QueryClientProvider to set one» (log de Next) | — | Defecto **funcional**, no de contraste; ver OQ-033 |

**Unknown:** rutas con datos que la semilla no genera (estados de error/vacío de cada pantalla), el resto de pantallas con sesión `entra` (mismos componentes), lector de pantalla, y WCAG 2.2 criterios no automatizables (foco no oculto, tamaño de objetivo, arrastrar).

## 2. Alcance
**En alcance:** corregir F-1..F-3 (y F-4 con un token `ai-strong` (OQ-032 B)) con los mismos tokens ya usados en `admin/users` (`text-hub-slate-600`, `text-green-800`, `text-red-700`); añadir una prueba automática que impida regresiones; documentar el criterio. **Fuera de alcance:** rediseño visual, cambios de layout, nuevos componentes, auditoría manual WCAG 2.2 completa (queda en T-0802), `/documents` (OQ-033 A: tarea aparte).

## 3. Requisitos (EARS)
| ID | Requisito | Criterios de aceptación |
|---|---|---|
| FR-A11Y-01 | El texto secundario sobre fondos claros deberá tener contraste ≥ 4.5:1 (3:1 si es texto grande). | F-1: ninguna violación `color-contrast` por `slate-400` en las 24 rutas, EN/ES, 1280/390 px. Los usos sobre fondo oscuro (menú lateral) no cambian |
| FR-A11Y-02 | Los badges de estado deberán tener contraste ≥ 4.5:1 sin depender solo del color. | F-2/F-3: el texto del badge sigue incluyendo la palabra de estado (ya es así); ratio medido ≥ 4.5 sobre su fondo real |
| FR-A11Y-03 | Los botones de acción de IA deberán cumplir 4.5:1 con texto blanco (token `ai-strong`, OQ-032 B). | F-4 sin violaciones |
| FR-A11Y-04 | El sistema no deberá reintroducir infracciones de contraste: una prueba automatizada lo comprobará. | La prueba falla si se vuelve a usar la combinación prohibida (mutación comprobada) |
| NFR-A11Y-02 | Los cambios no alteran comportamiento ni textos. | `pnpm verify` y Playwright completos en verde; capturas antes/después de dashboard y tickets (comparación visual manual) |

## 4. Casos límite
Texto sobre estados `hover`/`disabled` (axe no los evalúa: **Unknown**); modo oscuro no existe en el producto; tokens `slate-400` legítimos en `sidebar` y en superficies oscuras; contraste de bordes/iconos (WCAG 1.4.11) no cubierto por la regla `color-contrast`.

## 5. Estrategia de validación
TDD: (1) prueba de regresión estática (rojo con los 52 usos actuales no justificados, verde tras corregir) o, si la revisión del propietario lo desaconseja, auditoría axe en E2E de Playwright con el mismo criterio; (2) auditoría axe en scratchpad (24 rutas × ES/EN × 2 anchos) antes/después; (3) `pnpm verify`; (4) Playwright demo completo. Sin dependencia nueva en el repositorio (axe solo en scratchpad).
