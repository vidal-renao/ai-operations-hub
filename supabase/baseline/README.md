# Baseline de estructura — esquema `hub`

`hub_structure.sql` es un snapshot de **solo estructura** del esquema `hub` del
proyecto Supabase compartido (`focgfmhgfmhmcbywwsej`), tomado el 2026-12-06 con
consultas SELECT de solo lectura. No contiene datos, secretos ni objetos fuera de `hub`
(salvo la extensión `vector`, que `hub.embedding` necesita).

**No es una migración.** No ejecutar sobre la base compartida. Su uso previsto es crear
una base efímera (p. ej. `postgres:17` como servicio de CI) para tests de RLS, seed y E2E.

## Verificación realizada

- Aplicado con `psql -v ON_ERROR_STOP=1` sobre una base vacía (PostgreSQL 16 + pgvector 0.8).
  Resultado: 25 tablas, 25 políticas, 22 tablas con RLS forzada, 2 funciones, 1 trigger.
- Con la semilla demo cargada, `pnpm rls-check` pasa y la suite completa (`pnpm test`) pasa
  con `DATABASE_URL` apuntando a esa base. Incluye los tests cross-tenant de CRM reales.
- Incluye los privilegios (GRANT) del proyecto vivo. Desde `hub_021_revoke_anon_organization_select`
  (aplicada 2026-12-06), `anon` no tiene SELECT sobre `hub.organization`; el baseline ya lo refleja.
  Nota: esa edición del baseline no se ha vuelto a aplicar sobre una base limpia; se verificó
  sobre el vivo con consultas de privilegios.
- Huella de catálogo (md5 de columnas, restricciones, índices, políticas y funciones)
  comparada con el proyecto vivo, con el mismo `search_path`: columnas, índices,
  restricciones, políticas y funciones coinciden. Pendiente: validar sobre PostgreSQL 17,
  que es la versión de Supabase.

## Limitaciones conocidas

- Las migraciones de `supabase/migrations/` no reflejan todo el esquema vivo; este
  baseline sí. Ver `MEMORY.md`.
- `cron_heartbeat`, `organization` y `"user"` tienen RLS activa sin `FORCE`, como en el vivo.
- El rol `postgres` del proyecto tiene `BYPASSRLS`; los tests de aislamiento deben usar un
  rol sin ese privilegio.

## Uso en CI

`scripts/ci-db-init.sh` crea los roles `anon`/`authenticated`/`service_role` y aplica este baseline en la base efímera de CI (OQ-016). Rechaza cualquier host que no sea local.

## Migraciones pendientes en bases efímeras

`scripts/ci-db-init.sh` aplica, después del baseline, las migraciones del repo que **aún no están en el proyecto vivo** (hoy: `hub_023_invitation.sql` y `hub_024_org_setting.sql`; ambas **ya aplicadas al vivo el 2026-12-12**, pero el baseline aún no las incluye). Cuando una se aplique al vivo y se regenere el baseline, se retira de la lista del script.
