# Adaptación técnica del harness

> Decisión actual del propietario, 2026-11-29. Supabase Auth, una empresa por usuario y CRM para hoteles, inmobiliarias e IT/MSP. `specs/0010-sector-crm.md` y ADR-007 sustituyen las referencias Entra y acceso multiempresa del mismo usuario en esta fase.

Referencia histórica del Harness: `f338d6f0e8a7b960ea76a437d2a45d5cd8883110`. Desde 2026-12-12, referencia documental aprobada: [0645d8ba03c683475e7ad07189b30677ad32b0c4](https://github.com/vidal-renao/vidal-harness-template/tree/0645d8ba03c683475e7ad07189b30677ad32b0c4). Estado central candidato, NO-GO operativo; no se activa Bootstrap, MCP, agentes ni CI. AGENTS.md gobierna ejecución; specs y ADR aceptados gobiernan producto.

## Contratos del proyecto

- Producto y arquitectura en `../../specs/0001-spec.md`, `../../specs/0002-architecture.md` y `../../specs/adr/`.
- Modelo y aislamiento en `../../specs/0003-data-model.md`.
- Autenticación vigente en `../../specs/0010-sector-crm.md` y ADR-007. `../../specs/0009-real-auth.md` y ADR-006 conservan el historial de la decisión sustituida.
- Requisitos EARS en `../spec/ears.md`, tareas de esta revisión en `../tasks/phase-1.md` y resultados en `../audits/2026-11-29-harness.md`.

## Fronteras existentes

Next.js 15 y React 19 en `apps/web`. tRPC valida entradas y comprueba permisos. `packages/core` carga configuración con Zod y resuelve RBAC. `packages/modules` compone menús. `packages/db` concentra Drizzle y el esquema `hub`. `packages/ai` concentra proveedores. La cola reside en PostgreSQL y pg_cron invoca el runner, conforme a ADR-001.

La lógica pura ya tiene fronteras comprobables en `packages/workflow` y `apps/web/src/lib/agent/runtime.ts`. Los routers coordinan servicios externos y persistencia. Los cambios futuros conservan estas fronteras y sus pruebas.

## Limitaciones verificadas

`getSession()` exige identidad Supabase verificada y una única pertenencia activa; ya no devuelve propietario demo. El acceso ordinario usa `DATABASE_URL` y rechaza roles `SUPERUSER` o `BYPASSRLS` antes de fijar el tenant. El aprovisionamiento y el runner usan `DATABASE_SERVICE_URL` por separado. Falta validar esta separación contra las credenciales y políticas de la base Supabase compartida. El baseline histórico completo de migraciones tampoco está en el repositorio; revisar `database-baseline.md` antes de aplicar deltas SQL al proyecto remoto.

La plantilla histórica contenía MCP locales; la revisión candidata actual los deja vacíos por defecto. No se importa configuración nativa ni se activa MCP. Usar herramientas realmente disponibles y modelos según AGENTS.md. No ejecutar el generador en este proyecto existente.

## Ejecución

Para cada tarea se referencia EARS y el requisito original, se reproduce un fallo pertinente, se implementa el cambio mínimo y se actualiza MEMORY.md con resultados reales. Las tareas de documentación o actualización de dependencias usan las verificaciones adecuadas a su naturaleza.

Gate 0 requiere validación con casos reales anonimizados. Gate 1 requiere revisión humana del MVP y sus pruebas antes de producción. Los cambios de autenticación y su corte a producción conservan además el gate explícito de T-1054.
