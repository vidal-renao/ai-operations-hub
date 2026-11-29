# Preparación de la base de datos Supabase

Documento actualizado el 2026-11-29 para Supabase Auth, proyecto compartido y una empresa por usuario, según 0010 y ADR-007.

## Estado comprobable del checkout

Los SQL de `packages/db/migrations/013_*.sql` a `021_*.sql` son deltas sobre el esquema `hub` existente. El repositorio carece de un historial completo o una instantánea SQL revisada que permita reconstruir el resto de `hub`, incluidas políticas, triggers, funciones y dependencias como pgvector. Aplicar cada delta solo si no figura ya en la línea base recuperada.

`pnpm db:migrate`, `pnpm db:push` y `pnpm --filter @hub/db rls:apply` terminan con código 1 y explican este bloqueo. Los dos comandos internos antes imprimían instrucciones y terminaban con éxito sin ejecutar una migración. `db:push` ya no invoca un push de Supabase sin historial revisado. El preflight descrito aquí inspecciona el estado de una base configurada mediante una transacción de solo lectura.

## Recuperación del baseline

1. Identificar la instancia de origen y su versión real de PostgreSQL. La configuración Supabase del checkout indica PostgreSQL 17 y parte de la documentación histórica indica 16. Usar la versión comprobada del origen para la primera restauración de desarrollo.
2. Recuperar el historial SQL original de `hub` o una instantánea SQL revisada del esquema actual. La instantánea requiere registrar procedencia y estado de cada delta 013–021 para aplicarlo una única vez.
3. Exportar exclusivamente el esquema `hub` usando un acceso autorizado de lectura. Un ejemplo con una conexión ya configurada en un archivo de servicios PostgreSQL protegido es el siguiente.

```bash
PGSERVICE=hub-source pg_dump \
  --schema=hub \
  --schema-only \
  --no-owner \
  --no-privileges \
  --file=/workspace/scratch/hub-schema-review.sql
```

El nombre de servicio es local a la configuración segura del entorno. Introducir sus valores de conexión mediante esa configuración. Las definiciones de funciones pueden contener valores incrustados, por lo que el SQL exportado se revisa antes de versionarlo. El dump del esquema no incluye los datos de otras aplicaciones.

4. Revisar el SQL, su ámbito y las dependencias. Un dump filtrado por esquema puede referenciar extensiones o tipos que se deban preparar aparte. Las tareas `pg_cron` y `pg_net` son globales en el proyecto compartido. Su configuración de desarrollo se registra explícitamente y se limita al runner de este proyecto.
5. Restaurar el baseline en una base desechable de desarrollo. Probar creación de tickets con el trigger que asigna `ticket_number`, cola de workflows, auditoría y documentos. Generar tablas desde Drizzle no reconstruye esos comportamientos externos al modelo TypeScript.
6. Revisar duplicados de identidad Supabase, membresías múltiples y asociaciones de rol antes del delta 013. Los conflictos requieren resolver los datos de forma explícita. El delta no fusiona usuarios ni elige una empresa arbitrariamente.
7. Aplicar los deltas pendientes sobre esa copia, manteniendo un registro de lo ya aplicado. Configurar los privilegios de las nuevas tablas para el rol runtime inspeccionado. El SQL actual de estos deltas no es un runner que descubra o repita automáticamente migraciones.

## Conexiones y comprobaciones

`DATABASE_SERVICE_URL` se usa exclusivamente en servidor para resolver identidad, alta, seed, cron e inspección. `DATABASE_URL` usa el rol de aplicación sin SUPERUSER ni BYPASSRLS. El cliente valida ese rol en cada transacción tenant. Los privilegios del runtime abarcan solo los objetos necesarios de `hub`. La pertenencia de usuario se verifica en servidor antes de fijar `app.tenant_id`.

Las conexiones remotas verifican certificados TLS. Si la conexión seleccionada necesita una CA adicional, configurar `NODE_EXTRA_CA_CERTS` al arrancar Node. El cliente admite PostgreSQL sin TLS únicamente en localhost, 127.0.0.1 y ::1 para desarrollo local.

Con la conexión de servicio configurada, ejecutar el inventario estructural actual desde la raíz del repositorio.

```bash
pnpm db:baseline
```

El inventario consulta únicamente catálogos de PostgreSQL para el namespace `hub` y utiliza una transacción `read only`. Compara las tablas y columnas declaradas por Drizzle, tipos, nulabilidad y ENABLE/FORCE RLS de las tablas que lo requieren. Incluye el modelo actual con los deltas CRM y sectoriales. Una copia anterior a esos deltas mostrará los elementos actuales que aún faltan. Las diferencias terminan con código 1. La ausencia de `DATABASE_SERVICE_URL` también termina con código 1 antes de conectar.

El inventario es una comprobación estructural parcial. Constraints, índices, defaults, triggers, funciones, privilegios y políticas se contrastan con el SQL recuperado y mediante pruebas reales. El inventario correcto no establece por sí solo que una migración sea segura o que la aplicación esté lista.

Después de preparar la copia de desarrollo y ambas conexiones, ejecutar las comprobaciones de aislamiento y las pruebas del proyecto.

```bash
pnpm rls-check
pnpm verify
```

El comprobador RLS inspecciona políticas mediante servicio y utiliza el rol real de `DATABASE_URL` para probar visibilidad del propio tenant y rechazo del tenant ajeno. Requiere datos sintéticos de al menos dos empresas. `pnpm db:seed` modifica fixtures de demostración existentes, por lo que se ejecuta sobre la base de desarrollo designada. Sus tres tenants históricos no constituyen un alta automática de empresas reales ni validación de los tres sectores actuales.

## Supabase Auth y proyecto compartido

Una instancia de PostgreSQL aislada comprueba SQL y RLS. Las pruebas de registro y sesión necesitan además Supabase Auth local o remoto configurado. Deben comprobar login, confirmación de correo, callback PKCE, cierre de sesión y alta de la empresa. Mantener las redirecciones y configuración de otras aplicaciones al añadir el origen de este proyecto.

La aplicación resuelve el UUID verificado de Supabase mediante `hub.user` y su única membresía. Los correos, headers y campos de un formulario no conceden pertenencia. La clave de servicio de Supabase permanece en servidor para sus operaciones autorizadas.

## Bloqueos que siguen abiertos

- Recuperar y revisar el baseline completo y confirmar su versión de origen.
- Comprobar las dos conexiones y sus permisos en la base de desarrollo seleccionada.
- Configurar Supabase Auth y probar el flujo completo con correo y las URLs del entorno.
- Validar los deltas, triggers, funciones, políticas y privilegios contra ese baseline.

Los ensayos anteriores con PostgreSQL efímero cubren contratos concretos. La validación de una copia real recuperada y la integración completa con Supabase siguen pendientes. La publicación de producción conserva los gates del proyecto.
