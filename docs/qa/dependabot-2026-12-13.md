# Informe de vulnerabilidades de dependencias — 2026-12-13

**Tipo:** solo informe. No se ha actualizado ninguna dependencia (requiere autorización del propietario).
**Fuente:** `pnpm audit --json` sobre `pnpm-lock.yaml` de `main` @ `37b1ebb` (base de avisos del registro npm / GitHub Advisory Database). La API de alertas de Dependabot devolvió `403 Resource not accessible by integration` a la sesión, así que no se han leído las alertas de Dependabot directamente; GitHub informó en el push de **63** alertas (6 críticas, 33 altas, 23 moderadas, 1 baja).
**Totales de `pnpm audit`:** 5 críticas, 38 altas, 26 moderadas, 1 baja. Las cifras no coinciden exactamente con las de Dependabot (distinta deduplicación por ruta y aviso): **Unknown** cuál es la 6.ª crítica de Dependabot.

**Etiquetas:** Verified (comprobado en el lockfile o el código) · Proposed (recomendación) · Unknown.

## 1. Críticas

| Paquete (versión) | Entra por | Aviso | Corregido en | ¿Llega a producción? |
|---|---|---|---|---|
| `next` 15.5.27 | `apps/web` (directa) | GHSA-2464-fhr4-w9xw — RCE sin autenticar en la API de optimización de imágenes cuando se usan SVG | `>=15.5.28` | **Sí.** `next.config.ts` no activa `images.dangerouslyAllowSVG` (valor por defecto `false`), lo que probablemente reduce la exposición; **Unknown** si el vector exige esa opción. Prioridad máxima. |
| `vitest` 2.1.9 | raíz (dev) | GHSA-5xrq-8626-4rwp — lectura y ejecución de ficheros con la UI de Vitest escuchando | `>=3.2.6` (major) | No: solo desarrollo/CI, y solo con `vitest --ui`. |
| `tinypool` 1.1.1 | `vitest` (dev) | GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr — prototype pollution → RCE | `>=2.1.2` | No: solo desarrollo/CI. |
| `cross-spawn` 7.0.6 | `eslint` (dev) | GHSA-ghv9-86vm-4v8m — inyección de comandos en Windows con ficheros batch | `>=7.1.0` | No: solo desarrollo, y solo en Windows. |

## 2. Altas que llegan a producción (runtime de `apps/web`)

| Paquete (versión) | Entra por | Avisos | Corregido en | Exposición (Verified en el código) |
|---|---|---|---|---|
| `next` 15.5.27 | directa | GHSA-p3m5-59mp-jv5r — DoS en App Router con Server Actions | `>=15.5.28` | Sí: la app usa server actions (p. ej. `/login`). Se corrige con la misma subida de parche que la crítica. |
| `sharp` 0.34.5 | `next` | GHSA-f88m-g3jw-g9cj, GHSA-rgj7-g3m4-5g8c, GHSA-wq5f-xc86-pv6w (libvips, libheif, librsvg) | `>=0.35.5` | Indirecta vía optimización de imágenes de Next. Depende de la versión de `sharp` que fije `next`. |
| `postcss` 8.4.31 | `next` | GHSA-6g55-p6wh-862q, GHSA-r28c-9q8g-f849 — lectura de ficheros vía `sourceMappingURL` | `>=8.5.18` | Baja en runtime: procesa CSS propio en build, no CSS de usuarios. |
| `@xmldom/xmldom` 0.8.13 | `mammoth` | 8 avisos (inyecciones que saltan `requireWellFormed`, ReDoS, coste cuadrático) | `>=0.8.15` | **Sí:** `apps/web/src/lib/documents/office.ts` procesa `.docx` subidos con `mammoth`. Requiere `docs.manage`, pero el contenido es controlado por el usuario (DoS posible). |
| `xlsx` 0.18.5 | directa | GHSA-4r6h-8v6p-xvw6 (prototype pollution), GHSA-5pgg-2g8v-p4x9 (ReDoS) | **Sin versión corregida en npm** (SheetJS publica las nuevas fuera del registro npm) | **Sí:** `office.ts` procesa hojas de cálculo subidas. Requiere decidir fuente alternativa o sustituir la librería. |
| `drizzle-orm` 0.33.0 | `@hub/db` | GHSA-gpj5-g38j-94v9 — inyección SQL por identificadores mal escapados | `>=0.45.2` (salto de minor con cambios de API) | Baja: no hay `sql.identifier`/`sql.raw` en `packages/db/src` (búsqueda verificada); los identificadores vienen del esquema, no del usuario. |
| `zod` 3.25.76 | `@hub/db`, `@hub/core`, `apps/web`, `@hub/workflow` | GHSA-mrhx-c7xc-m3w5 — memoria al validar colecciones grandes con restricciones | `>=4.6.6` (**major**: Zod 4) | Sí, en validación de entradas. Migrar a Zod 4 es un cambio de versión mayor: requiere aprobación. |

## 3. Altas solo de desarrollo / build (no llegan al runtime)

`brace-expansion`, `js-yaml`, `cross-spawn` (Windows), vía `eslint`/`typescript-eslint`; `nanoid`, `source-map-js`, `vite`, `postcss` 8.5.16, vía `vitest`; `browserslist` vía `autoprefixer` (build). Se corrigen actualizando `eslint`, `typescript-eslint`, `vitest` (major 3.x) y `autoprefixer`.

## 4. Recomendación (Proposed — pendiente de aprobación del propietario)

1. **Subir `next` a `>=15.5.28`** (parche dentro de 15.5; el rango `^15.5.27` ya lo admite, basta con actualizar el lockfile). Cierra la crítica de RCE y el DoS. Verificar con `pnpm verify` + e2e y una preview antes de producción.
2. **`@xmldom/xmldom` ≥ 0.8.15** mediante `pnpm.overrides` o subiendo `mammoth` si ya la trae.
3. **`xlsx`:** decidir entre la distribución oficial de SheetJS fuera de npm (≥ 0.20.2) o sustituir la librería. Decisión de arquitectura → abrir pregunta en `OPEN-QUESTIONS.md`.
4. **Desarrollo:** `vitest` 3.x (arrastra `tinypool`, `vite`, `nanoid`), `eslint`/`typescript-eslint` al día.
5. **Con spec propia:** `zod` 4 y `drizzle-orm` ≥ 0.45 (cambios de API en todo el monorepo).

Las moderadas y la baja no se detallan aquí; la lista completa se obtiene con `pnpm audit`.

## 5. Actualización 2026-12-14 — `next` 15.5.27 → 15.5.29 (autorizada por el propietario)

- Cambio: `apps/web/package.json` (`next` `^15.5.29`) y `pnpm-lock.yaml`. Sin otras dependencias directas modificadas.
- Resultado en `pnpm audit` (**Verified**): críticas 5 → 4, altas 38 → 37, moderadas 26 → 23. Desaparecen los avisos de `next`: GHSA-2464-fhr4-w9xw (crítica, RCE en la optimización de imágenes con SVG) y GHSA-p3m5-59mp-jv5r (alta, DoS con Server Actions), entre otros.
- Siguen abiertos (sin cambios): `sharp` 0.34.5 vía `next` (alta; **Unknown** si una versión posterior de `next` 15.5.x lo sube), `postcss` 8.4.31 vía `next`, `xlsx`, `@xmldom/xmldom`, `zod` 3.x, `drizzle-orm` 0.33 y las de desarrollo (`vitest`, `eslint`).
- Validación local: `pnpm typecheck`, `pnpm lint` y `pnpm test` (718 pasados, 150 omitidos) en verde; `next build` compila con 15.5.29. `rls-check` no se ejecutó en local (sin `DATABASE_URL`); lo cubre CI.
