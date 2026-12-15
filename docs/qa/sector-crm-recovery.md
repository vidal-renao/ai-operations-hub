# QA — Recuperación del CRM sectorial (hotel, IT/MSP, inmobiliaria)

Fecha: 2026-12-15 · Rama: `claude/kind-lamport-5wpj5g` · Entorno: PostgreSQL 16 local desechable (nunca la base compartida).

## Verified (local)
- `pnpm typecheck`: 0 errores. `pnpm lint --max-warnings 0`: limpio.
- `pnpm test` con BD local: 95 ficheros, 1186 tests OK, 23 omitidos. `rls-check` incluye las tablas nuevas.
- `pnpm --filter @hub/web build` OK (incluye `/book/[hotelSlug]`).
- Navegador (Playwright, `AUTH_MODE=demo`): hotel — ajustes, habitaciones, huésped, reservas, listado, búsqueda `q`, disponibilidad por fechas. La habitación ocupada (101, 22–24 dic) aparece «Unavailable» y bloqueada; la 102 se reserva sin problema. CRM contactos/tareas y dashboard cargan.

## Pending / Unknown
- Pantallas IT/MSP e inmobiliaria sin prueba en navegador.
- Migraciones `hub_025`–`hub_033` solo probadas en BD local; no aplicadas a `focgfmhgfmhmcbywwsej`.
- CI en GitHub de esta rama; despliegue a producción: no realizados.
