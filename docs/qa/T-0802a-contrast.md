# QA — T-0802a: contraste de las pantallas restantes

**Fecha:** 2026-12-12 · **Entorno:** local, PG16 efímero, `AUTH_MODE=demo`, tenant `novatech-msp` (no es producción ni el Supabase compartido).

## Método
axe-core (solo scratchpad, reglas `wcag2a/2aa/21aa/22aa` + `best-practice`), esperando `networkidle`. **24 rutas por idioma** (20 listados/formularios + hasta 4 detalles que la semilla permite), EN y ES, 1280 y 390 px. *Corrección:* la spec 0013 hablaba de «28 rutas»; el recuento real del script es 24 por idioma.

## Resultado
| Estado | Rutas con violaciones |
|---|---|
| Antes (EN) | 13 de 24 (solo `color-contrast`) |
| Después (EN) | 0 de 24 |
| Después (ES) | 0 de 24 |

`/documents` devuelve 500 (OQ-033, fuera de alcance), así que **no está auditada** en realidad: cuenta como ruta sin violaciones solo porque no renderiza. Su clase `bg-ai-bg text-ai` (estado «extracting») probablemente tampoco cumple: **Unknown**.

## Cambios
`text-hub-slate-400`→`slate-600` en fondos claros (el menú lateral conserva `slate-400`, lista blanca justificada); `text-success`→`text-green-800` (6.0:1 sobre el badge); `text-red-600`→`text-red-700`; nuevo token `ai-strong` #6544F0 (5.77:1 con blanco) en los 5 botones de IA.

## Guarda de regresión
`apps/web/src/lib/a11y-contrast.test.ts`: falla si reaparece una de las clases (salvo lista blanca). Estado inicial: rojo (4 fallos); tras la corrección: verde (9 tests); mutación (reintroducir `slate-400` fuera de la lista) detectada.

## Pruebas
Playwright demo completo: 65 passed, 11 skipped (`AUTH_MODE=entra`, **no re-ejecutados**; no dependen de colores). `pnpm verify` exit 0 (ver MEMORY.md).

## No cubierto (Unknown)
Hover/disabled, bordes e iconos (1.4.11), estados vacíos y de error no generados por la semilla, lector de pantalla, comparación visual «antes» (solo capturé «después»: dashboard y tickets sin cambios de layout).
