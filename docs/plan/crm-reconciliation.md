# Reconciliación del esquema hub y entrega CRM

## Integración aditiva sobre `main` (2026-12-09)

La rama `feat/crm-integration` combina `main` con los CRM sectoriales sin sustituir las tres tablas CRM que ya usa Production. El router conserva sus procedimientos planos y añade los procedimientos sectoriales. La migración `hub_023` añade los campos y claves necesarios, sincroniza el nombre visible de contacto con nombre y apellidos, y mantiene las acciones de borrado de las FK existentes. `hub_024`–`hub_029` añaden documentos y entidades sectoriales. `hub_030` limita los grants de las tablas nuevas y exige un login `hub_crm_runtime` sin `BYPASSRLS`; no crea ese login en el proyecto compartido.

El ensayo de esta integración restauró `supabase/baseline/hub_structure.sql` (25 tablas) en PostgreSQL 17 efímero y aplicó 023–030 en orden. La semilla se ejecutó dos veces para comprobar idempotencia y activó `msp_crm` para NovaTech. El chequeo RLS pasó con `hub_crm_runtime` como conexión de aplicación. Cinco pruebas contra PostgreSQL real ejercitaron el CRM común, escritura del contrato desplegado y lectura sectorial de las mismas filas, IT/MSP, inmobiliaria y hotel. El primer CI detectó pruebas heredadas que exigían erróneamente `BYPASSRLS` en `DATABASE_URL`. Ahora preparan datos con `DATABASE_SERVICE_URL` y prueban la aplicación con el runtime sujeto a RLS. La migración 030 concede los permisos precisos para agentes, flujos, documentos y lectura tenant de miembros. En una base fresca con la versión corregida pasaron 962 pruebas (6 omitidas) y el chequeo RLS; TypeScript, ESLint y el build de Next también pasan. La base, los roles y las credenciales del ensayo son locales y desechables.

El siguiente corte remoto requiere verificar el catálogo y los hashes de migraciones de Supabase en una nueva lectura, crear o comprobar los logins separados de servicio y runtime, guardar y restaurar un backup remoto de `hub`, configurar Preview con conexiones reales sin marcador `POOLER_HOST`, y probar Auth, RLS, los tres CRM y el contrato anterior en ese Preview. Después se revisan Gate 0, Gate 1 y T-1054 y se promueve exactamente el SHA validado. Esta integración no aplica migraciones ni modifica Vercel Production por sí sola.

La rama `feat/crm-cutover-rehearsal` parte de `feat/crm-delivery` en `02c72fb3c0e8c7717c7d115ba72c068c3dd433a7`. El trabajo se verificó en un worktree separado. © VIDAL ECOSYSTEM.

## Origen y aislamiento

- El checkout original conserva `main` en `df5802f` y `apps/web/env.local`. El archivo contiene una variable de integración y ninguna URI PostgreSQL. Se inspeccionaron únicamente los nombres y la presencia de valores. La regla de exclusión de Git es local y se añade además la ruta literal a `.gitignore` en el worktree. `git add --dry-run --all` confirmó que la exclusión deja el archivo fuera del staging.
- El MCP autenticado leyó el catálogo de `hub` y el historial con transacciones de solo lectura. La numeración remota 013–019 pertenece a otra secuencia. La copia recuperada contiene 22 tablas, una secuencia, 64 constraints, 34 índices adicionales, dos funciones, un trigger y 22 políticas. El export solo contiene DDL, sin datos ni configuración de otros esquemas. No incluye objetos gestionados de Auth, Storage ni cron.
- El ensayo usa PostgreSQL 17.6 y pgvector 0.8.0 en un contenedor con puerto vinculado a loopback. Se restauró el esquema real recuperado y solo se insertaron fixtures sintéticos. Antes de las tablas se verificó un login `hub_crm_runtime` con `USAGE` en `hub`, sin `CREATE`, `SUPERUSER`, `BYPASSRLS` ni membresías. Las comprobaciones de aplicación usan credenciales efímeras para dos roles distintos.

## Resultados observados

| Comprobación | Resultado |
| --- | --- |
| 013–022 sobre el catálogo recuperado | Los diez SQL finalizaron con éxito, de 22 a 42 tablas. El 022 convirtió el demo sintético y conservó su identidad. La segunda ejecución del 022 rechazó el estado posterior. |
| ITSM antes y después de 020 | El trigger generó el número de ticket. Al borrar un activo sin mantenimiento dependiente, el ticket conservó el comportamiento previo y quedó con `asset_id` nulo. |
| Permisos antes de 023 | El grant por defecto concedió acceso a `authenticated` en las 20 tablas nuevas. Con el runtime de prueba, organización devolvió cero filas incluso con tenant y un contexto vacío sobre la política anterior produjo `22P02`. |
| Corrección 023 | Cero grants CRUD de `anon` o `authenticated` en las 20 tablas nuevas. Runtime pudo ver su organización y fila CRM, quedó sin visibilidad sobre filas ajenas o sin contexto y rechazó el INSERT cruzado. El chequeo se conectó directamente como `hub_crm_runtime`. |
| Resolución de organización | Dos nuevas regresiones fallaron antes del cambio. El lookup inicial usa servicio antes de establecer el contexto. La actualización de módulos fija el contexto en una transacción runtime. |
| Comparación de tipos | PostgreSQL devuelve `numeric(18,4)` y Drizzle produce `numeric(18, 4)`. La regresión exige que ambos se comparen como equivalentes y que una escala realmente distinta falle. |
| Lote atómico y rollback | En una segunda base, correr 013–023 dentro de una única transacción y hacer rollback dejó 22 tablas, el slug anterior y una membresía. El commit con esos mismos SQL dejó 42 tablas, el slug convertido, la misma membresía y cero grants de lectura heredados para `authenticated` en los nuevos objetos CRM. |
| Recuperación después del commit | La compensación del 022 recuperó el slug anterior y los permisos de Admin. El ensayo conservó la membresía y una fila CRM escrita tras el corte. |
| Preflight del esquema corregido | `pnpm db:baseline` pasó con 38 tablas declaradas. La copia tiene 42 tablas físicas, incluidas las adicionales de la línea base compartida. |
| Verificación final | `pnpm verify` pasó TypeScript, ESLint, 846 pruebas y `rls-check`. Una prueba opcional quedó omitida. |

Las pruebas de integración en `crm-rehearsal.integration.test.ts` llaman a routers reales conectados a PostgreSQL, con un contexto de aplicación de prueba y sin credenciales de usuarios reales. Se habilitan mediante `HUB_CRM_REHEARSAL=1` y rechazan destinos distintos de `127.0.0.1/hub_crm_rehearsal`. El ensayo en navegador añade la sesión Auth y el transporte HTTP reales en local. La misma verificación queda pendiente en el Preview remoto.

- CRM común. Alta de empresa y contacto, consulta con permiso de lectura, rechazo de edición, rechazo de slugs y relaciones ajenas.
- IT/MSP. Contratos con SLA, presupuesto de importe exacto, permiso separado de ITSM para activos y alta/consulta de mantenimiento con auditoría.
- Inmobiliaria. Inmueble y coincidencia por presupuesto, visita, oferta y operación, con auditoría de la oferta.
- Hotel. Huésped, habitación, reserva, cálculo exacto por noche, rechazo de solapamiento y auditoría de la reserva.

## Bloqueo de Preview

Vercel mostró que `/api/health/cron` de `02c72fb` falla con `getaddrinfo EBUSY POOLER_HOST` al inicializar `DATABASE_SERVICE_URL`. La rama no tiene overrides de entorno. El MCP de Supabase exige un identificador de confirmación de coste para crear una rama de desarrollo y, al verificar el estado, solo aparece `main` del proyecto compartido. El fichero local no contiene las credenciales de una base aislada. Se necesita un destino de Preview aislado y una conexión de servicio y otra de runtime verificadas para ese destino, entregadas mediante un almacén de secretos o el flujo protegido del proveedor. La configuración de Vercel sigue pendiente.

En cuanto exista un destino verificado tras el ensayo, comprobar el hostname, el proyecto, la versión y el login efectivo en PostgreSQL. Almacenar las variables de DB, Auth y callback como overrides de `feat/crm-cutover-rehearsal` y reconstruir el Preview. Verificar el dominio y SHA efectivos, registro/login con datos de prueba, cron, permisos, RLS y los flujos sectoriales con un rol de consulta y otro de gestión. Registrar los errores de configuración o permisos por nombre y omitir valores sensibles.

## Evidencia y condiciones de corte

1. Con Gate 1 y T-1054 aprobados, registrar el SHA revisado en Preview, las migraciones aplicadas, las URLs verificadas y el deployment activo de Production consultando el alias. Verificar versión PostgreSQL y repetir los preflight de constraints, roles, privilegios por defecto, duplicados, referencias ITSM y demo.
2. Guardar una copia de esquema y una captura de recuperación protegida con `id`, slug, nombre, sector, módulos y timestamps del demo y con ID, permisos y timestamp de su rol Admin. Confirmar el mecanismo de copia/restauración del proveedor con alcance al esquema `hub`. Los datos de otras aplicaciones quedan fuera del procedimiento.
3. Generar los dos lotes con el renderizador de esta rama. **Estructura** aplica 013–021 y 023 en una transacción. **Demo** aplica 022 por separado después de verificar el registro estructural exacto. Revocar los grants por defecto de las tablas nuevas dentro de la transacción estructural evita exponerlos entre commits. Ejecutar con `ON_ERROR_STOP`; el renderizador fija el límite de espera de locks. Verificar inventario, grants, RLS y los SHA-256 del registro antes de avanzar.
4. Preparar el mismo SHA para Production con variables de Production y sin asignar el alias. Validar el despliegue candidato y asignar el alias solo después de los gates. Registrar la comprobación posterior de Auth, cron y rutas autorizadas.
5. Antes del commit, revertir la transacción ante cualquier desviación. Tras el commit, el rollback web devuelve el alias al despliegue anterior verificado. Conservar tablas y datos CRM. Si se necesita deshacer el 022, comparar la fila convertida y el rol con los valores esperados, bloquearlos, verificar que el slug anterior esté libre y restaurar la captura en una transacción. Si hay cambios concurrentes o uso posterior del demo, detenerse para conciliar el estado. Evitar una restauración global del Supabase compartido.

Al cierre de la inspección, el alias de Production apuntaba a un despliegue existente de `449d8a3`. Esta tarea solo consultó ese estado. No ejecutó migraciones en el Supabase compartido ni activó un despliegue.

## Ensayo gratuito reproducible

En la rama `feat/crm-cutover-rehearsal`, el primer pase en Supabase local verificó PostgreSQL 17.6 y reprodujo `db:baseline`, `rls-check` y `pnpm verify` con 846 pruebas correctas y una prueba opcional omitida. La instalación congelada y el build terminaron. El rollback estructural dejó 22 tablas y el slug Legal. El commit estructural dejó 43 tablas, incluido el ledger, sin modificar el slug. La fase demo posterior dejó once entradas en el ledger y convirtió el slug conservando la identidad. Ambos lotes rechazaron la repetición. La prueba poscommit recuperó el demo y conservó un registro CRM escrito tras el corte.

La comprobación directa como `hub_crm_runtime` verificó lectura y escritura propias, rechazo de lectura y de inserción cruzadas y contexto de tenant vacío. El fixture SQL verificó el número del ticket, el `SET NULL` al borrar un activo sin mantenimiento, el `RESTRICT` cuando sí lo tiene y el rechazo de referencias entre tenants.

El rol inicial carecía de permisos de lectura para los contadores del dashboard y de escritura para confirmar documentos y crear su trabajo en cola. El delta 023 concede solo los permisos requeridos sobre esas tablas, manteniendo FORCE RLS. El primer intento de confirmación de correo también mostró `/` y `/setup` prerenderizadas con la redirección de configuración ausente. Ambas rutas pasan a resolver la sesión en cada solicitud.

Chrome reprodujo además que el intercambio PKCE devolvía sesión pero el callback redirigía al hostname interno, distinto del origen de la cookie. La prueba de callback falló con esa diferencia y pasó al redirigir al origen de `APP_URL`. El build marcó `/` y `/setup` como dinámicas. El pase posterior de `pnpm verify` dio **847 pruebas correctas y una omitida**, con TypeScript, ESLint y RLS correctos. `pg_dump --schema=hub --format=custom` y `pg_restore --exit-on-error` conservaron 43 tablas y el ledger de 11 entradas en otra base local.

El recorrido en Chrome, sobre el build de producción y con Mailpit y Supabase locales, completó los siguientes escenarios:

| Área | Evidencia local |
| --- | --- |
| Auth y empresas | Registro, confirmación de correo y callback PKCE en la misma sesión, alta de una empresa por sector, logout, API anónima rechazada y login con contraseña. |
| CRM común | Alta de empresa desde formulario, contactos, oportunidades, tareas y actividad mediante la API autenticada y comprobación en UI. Rechazo de una ruta y de consultas API cruzadas entre empresas. |
| IT/MSP | Ticket numerado, vínculo con contrato, activo, mantenimiento y presupuesto en unidades menores. Las pantallas mostraron los datos creados. |
| Inmobiliaria | Inmueble, interesado, coincidencia por presupuesto, visita, oferta y operación recuperada por API. Se verificaron las pantallas y la ausencia del menú hotelero. |
| Hotel | Huésped, habitación, solicitud convertida en reserva, presupuesto por noche y rechazo de solapamiento. Se verificaron los listados. |
| Documentos | URL firmada de Storage, subida binaria, confirmación con trabajo en cola y vínculo verificable con una oportunidad. La indexación y los proveedores de IA quedaron fuera del ensayo. |
| Permisos por sector | El navegador mantuvo los listados de lectura, ocultó los enlaces restringidos de cada sector y obtuvo `FORBIDDEN` al intentar una escritura en los tres tenants con roles sintéticos de solo lectura. |

La última ejecución de Chrome terminó con código cero tras las ocho comprobaciones. El cambio `f047717` corrige las pestañas de configuración en MSP y hotel usando los permisos que ya resolvía la página. Las rutas conservan su comportamiento de consulta y las mutaciones conservan sus guardas. Después del cambio pasaron de nuevo el preflight, `pnpm verify` con 847 pruebas correctas y una omitida, y el build web.

`/api/health/cron` respondió HTTP 200 con `down` en el ensayo. La conexión local de servicio funcionó y el scheduler externo quedó fuera de la prueba.

La instantánea de solo DDL se conserva en `packages/db/fixtures/hub-baseline-pg17.sql`. Su SHA-256 al recuperar el archivo era `a3fddb7f7029743e3d941fb3f9ad974bba0da87e0604e1b24880055bb1106d03`. Está limitada a `hub`, sus roles de prueba y pgvector. La secuencia registrada por Supabase en el proyecto compartido y los deltas de este repositorio tienen orígenes distintos.

1. Con Docker y Supabase CLI 2.95.4, comprobar los puertos 55620–55624 y 3360. Copiar `packages/db/fixtures/supabase-crm-rehearsal.toml` como `supabase/config.toml` dentro de un directorio nuevo llamado `HubCrmCutoverLab` bajo `LOCALAPPDATA`. Iniciar desde ese directorio con `supabase start -x realtime,studio,postgres-meta,imgproxy,edge-runtime,logflare,vector,supavisor`. Si Storage tarda, comprobar su endpoint o su fila en Docker antes de darlo por operativo. Tratar la salida de `supabase status` como sensible.
2. Desde la raíz del repo, ejecutar `powershell -File packages/db/scripts/restore-crm-local.ps1`. Valida el contenedor y los puertos loopback, crea la base de la aplicación, aplica la copia revisada y los lotes sobre fixtures, crea el bucket privado y configura los dos archivos dotenv ignorados. Conservar separados el administrador de migración, el servicio de la aplicación y `hub_crm_runtime`. El script rechaza sobrescribir dotenv existentes.
3. Ejecutar `pnpm install --frozen-lockfile`, `pnpm db:baseline`, `pnpm verify` y `pnpm build`. Para incluir las pruebas de routers PostgreSQL, cargar `HUB_CRM_REHEARSAL=1` y ambas variables de conexión en el proceso de `pnpm verify` desde el dotenv generado. Ejecutar `packages/db/fixtures/verify-crm-cutover.sql` con `psql -X -v ON_ERROR_STOP=1` como administrador del ensayo. La prueba de constraints revierte sus fixtures.
4. Iniciar el build con `pnpm --filter @hub/web start --hostname 127.0.0.1 --port 3360`. Instalar Playwright 1.56.1 fuera del repo. Fijar `HUB_PLAYWRIGHT_MODULE` a su `index.mjs`, `HUB_BROWSER_PATH` a Chrome instalado y `HUB_CRM_REHEARSAL=1`. Ejecutar `node apps/web/scripts/e2e-crm-rehearsal.mjs`. Todas las cuentas, correos y credenciales de la prueba se generan localmente. La prueba rechaza URLs de confirmación o subida ajenas al stack del ensayo y omite los tokens de sus salidas.
5. Detener Next y el proyecto Supabase local iniciado para el ensayo. El comando `supabase stop --workdir <directorio-del-ensayo>` conserva los datos locales. No detener contenedores de otros proyectos.

## Comandos del corte revisable

Generar artefactos de solo lectura para revisión y conservar sus hashes. La generación no se conecta a ninguna base.

```sh
node packages/db/scripts/render-crm-cutover.mjs preflight > crm-preflight.sql
node packages/db/scripts/render-crm-cutover.mjs structure > crm-structure.sql
node packages/db/scripts/render-crm-cutover.mjs demo > crm-demo.sql
node packages/db/scripts/render-crm-cutover.mjs structure rollback > crm-structure-rehearsal.sql
```

En un PostgreSQL 17 de ensayo, restaurar la instantánea y repetir rollback, estructura y demo en ese orden. Antes de ejecutar sobre un destino autorizado, generar un respaldo con `pg_dump --schema=hub --format=custom` y exportar el inventario y la captura del demo a un destino seguro. Abrir el respaldo con `pg_restore --list` y verificar la restauración en una copia aislada. Mantener el rol de migración bajo un servicio `PGSERVICE` protegido y verificar la identidad del destino fuera de los scripts SQL.

**Estructura.** Ejecutar el archivo revisado con `psql -X -v ON_ERROR_STOP=1 -f crm-structure.sql` solo tras autorización. Esperar diez filas con SHA-256 en `hub.crm_delivery_migration`. Validar los grants del runtime y de servicio, las políticas y los FK compuestos. El slug del demo debe seguir siendo el original. La repetición de la fase debe abortar.

**Demo.** Verificar que el slug de destino esté libre y capturar la fila y el rol Admin de origen. Ejecutar el segundo archivo en una ventana aprobada después de superar la fase estructural. Debe quedar una undécima fila de registro, con identidad y membresías del demo conservadas. En caso de compensación, conservar la fila del registro como evidencia y documentar la compensación antes de evaluar otra ejecución.

**Preview.** Configurar `DATABASE_URL` con el login sin bypass, `DATABASE_SERVICE_URL` con el servicio, `APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` como variables del entorno autorizado. Validar el pooler real sin copiar credenciales al informe. Confirmar callback exacto, Auth, Storage, cron y menús sectoriales antes de evaluar el corte de Production. El ensayo anterior al corte se realiza en el stack gratuito local. La validación alojada requiere una evolución compatible del esquema compartido y las dos conexiones verificadas.

## Revalidación del candidato y bloqueo del corte compartido

El propietario aprobó la estrategia aditiva A de OQ-004 el 2026-12-09. También confirmó exigir nombre y apellidos separados en contactos y empresa, etapa, importe y moneda explícitos en oportunidades. Las reglas de borrado, la implementación del mapeo y las pruebas de lectura y escritura con ambos SHAs siguen pendientes. Estas decisiones no desbloquean el lote remoto ni la promoción por sí solas.

### Contrato de compatibilidad que debe ensayarse

La comparación está basada en los esquemas Drizzle de `main/449d8a3` y de esta rama. Es un inventario de diferencias, no una autorización para inferir valores comerciales ni para alterar filas existentes.

| Tabla | Production | Candidato | Condición de compatibilidad |
| --- | --- | --- | --- |
| `crm_account` | `industry`, `website` opcionales; sin `email` | `email` opcional; FK compuestas requieren `(id, tenant_id)` único | Añadir `email` y la unicidad compuesta sin eliminar columnas existentes; probar ambos lectores y escritores. |
| `crm_contact` | `first_name` y `last_name` obligatorios; `job_title`; `account_id` con `SET NULL` | `name` obligatorio, `notes`; `account_id` con FK compuesta y `RESTRICT` | Pedir y guardar nombre y apellidos por separado; mantener `name` derivado de ambos para el lector candidato. Nunca separar automáticamente `name`. Conservar `job_title`. No imponer `RESTRICT` ni reemplazar la FK de Production sin ensayar su borrado. |
| `crm_deal` | `account_id`, `stage`, `amount`, `currency` obligatorios; `expected_close_date` | `account_id` opcional, `notes`; no almacena etapa ni importe | Pedir empresa, etapa, importe y moneda explícitos en cada alta; conservar estos campos y `expected_close_date`, y añadir `notes`. No inventar valores ni permitir altas incompletas en la versión candidata. |

Pruebas de aceptación antes del lote compartido: aplicar el esquema evolutivo a una copia con las tres tablas y datos sintéticos; ejecutar CRUD y borrados de ambos SHAs contra el mismo esquema; validar RLS y FK entre tenants; comprobar que el rollback del alias web conserva legibles todas las filas creadas por cualquiera de las versiones. Repetir con al menos un registro por tabla, aunque el último inventario remoto mostrara cero filas. Si una escritura del candidato exige inventar un dato obligatorio de Production, detener ese flujo y resolver su contrato de producto antes del corte.

Casos concretos del contrato aprobado: rechazar contacto sin nombre o apellidos, conservar cada campo al editar desde cualquiera de las versiones y comprobar el `name` mostrado; rechazar oportunidad sin empresa, etapa, importe o moneda; comprobar que un importe cero es explícito y no un valor inferido; editar desde ambos SHAs sin perder campos que uno de ellos desconoce. Ensayar la eliminación y desvinculación de empresa y contacto antes de fijar la regla de borrado definitiva. Las pruebas deben usar las columnas y restricciones reales del esquema compartido, no únicamente las migraciones nuevas sobre una base vacía.

GitHub y el worktree coincidían al inicio en `8a0aa1a179b35ca45d15251e6a6a2827e993f30e`. El checkout original y `apps/web/env.local` se conservaron. El alias de Production de Vercel resolvió a `main/449d8a3dabef93419084eb569fbfa9792497e49e`. La Preview inicial servía el SHA de la rama y respondió 200 en login y registro. La ruta protegida redirigió a login, la API sin sesión devolvió 401 y la salud de cron devolvió 500. El error histórico de `POOLER_HOST` está registrado arriba. La inspección actual no atribuye el 500 a una causa concreta.

El MCP autenticado confirmó el proyecto compartido en PostgreSQL 17.6 y leyó el esquema en transacciones de solo lectura. Hay 25 tablas, 237 columnas, 76 constraints, 75 índices incluyendo los que respaldan constraints y 25 políticas. Las 25 tablas tienen ENABLE RLS y 22 tienen FORCE. La copia revisada tiene 22 tablas. Las entradas remotas `hub_020_crm_schema`, `hub_021_revoke_anon_organization_select` y `hub_022_revoke_authenticated_session_account` son posteriores a esa copia y corresponden a cambios distintos de los SQL locales con esos prefijos.

| Evidencia | Impacto |
| --- | --- |
| `crm_account` remoto tiene `industry` y `website`, y carece de `email` y de unicidad compuesta. | El 014 intenta crear una tabla que ya existe. |
| `crm_contact` remoto exige nombre y apellido por separado y usa una FK simple de empresa con SET NULL. | El 014 usa un nombre único, notas y una FK compuesta con RESTRICT. |
| `crm_deal` remoto exige empresa y moneda, usa `stage`, importe decimal y fecha de cierre. | El modelo candidato tiene otros campos y referencias compuestas. Se requiere un contrato de transición para ambos lectores. |
| Los tres objetos remotos tienen FORCE RLS y grants CRUD a `authenticated`. El privilegio por defecto del propietario sigue concediendo acceso. | Revisar los grants efectivos con una migración de compatibilidad y conservar las revocaciones ya aplicadas. |
| Las tres tablas tenían cero filas en la lectura. El código del SHA de Production contiene el router y los tres modelos. | Las tablas forman parte de una versión activa que puede recibir escrituras. |
| Cero duplicados de identidad o membresía, roles cruzados, vínculos de documentos cruzados, relaciones ticket–activo cruzadas o referencias de cliente heredadas. Hay un demo Legal con un Admin, el slug destino está libre y el ledger está ausente. | Estos controles favorables siguen sujetos a una nueva lectura antes de cualquier corte. |

El lote de `8a0aa1a` falló con `crm_account already exists` al reproducir la forma del catálogo remoto en una base efímera. Tres regresiones fijan el contrato del renderizador. El preflight usa una transacción de solo lectura y lista los nombres exactos en conflicto. El lote estructural repite el control bajo el lock transaccional antes de crear el ledger y verifica que el login dedicado no tenga atributos privilegiados, membresías ni CREATE en `hub`. En el ensayo con deriva, ambos modos rechazaron las tres colisiones y se conservaron las 25 tablas sin ledger. Los deltas 013–023 mantienen sus hashes y 022 conserva su ejecución separada.

En una segunda base local, preflight y rollback dejaron 22 tablas, el demo Legal y ningún ledger. El commit estructural dejó 43 tablas y 10 entradas. La conversión separada dejó 11 entradas y mantuvo el ID del tenant. Las dos fases rechazaron su repetición y los 11 SHA-256 coincidieron con los archivos exactos. `pg_dump --schema=hub --format=custom`, `pg_restore --list` y `pg_restore --exit-on-error` dejaron en otra base local 43 tablas, las 11 entradas y el demo convertido. La compensación poscommit restauró organización y Admin y conservó membresía, escritura CRM y ledger. Con el login runtime real se comprobó lectura y escritura propia, rechazo de accesos cruzados y de escritura sin contexto, y cero visibilidad con contexto vacío. El fixture de constraints confirmó SET NULL para tickets sin mantenimiento dependiente y RESTRICT cuando existe mantenimiento.

El corte queda bloqueado por la compatibilidad con el CRM ya desplegado, la falta de un respaldo remoto de `hub` restaurado y verificado, y la falta de conexiones de servicio y runtime comprobables. El catálogo remoto carece de ambos logins dedicados del ensayo. Los dos nombres de variable de base de datos existen en Vercel como sensibles y sin override para la rama. El host y el usuario efectivo no pudieron verificarse con los canales disponibles. No se modificaron variables, callbacks, base compartida, demo ni alias. La decisión de transición está registrada en OQ-004. Antes de solicitar Gate 1 se requiere una ruta compatible ensayada con ambos contratos, respaldo recuperable y Preview autenticada para el SHA que se vaya a promover. Gate 0 y T-1054 también siguen pendientes.

### Pasada final del ensayo local

- `pnpm install --frozen-lockfile --offline`, `pnpm db:baseline`, `pnpm verify` y `pnpm build` terminaron con código cero. `verify` incluyó TypeScript, ESLint, RLS y 850 pruebas correctas con una omitida entre 72 archivos. Se habilitaron las pruebas de integración PostgreSQL con las conexiones verificadas del laboratorio.
- `node apps/web/scripts/e2e-crm-rehearsal.mjs` terminó con código cero sobre el build de Next. Las ocho comprobaciones pasaron con Chrome, Supabase Auth y Mailpit. Cubrieron registro, confirmación PKCE, alta de empresas, sesión y logout, CRM común y los tres sectores, acceso cruzado en UI y API, subida firmada a Storage y escritura denegada para roles de solo lectura. La salud de cron devolvió 200 con estado `down`. Quedaron fuera el scheduler externo, la indexación y proveedores de IA.
- El preflight y el rechazo de colisiones están en `00067b9`. Los hashes del código SQL de migración y el build de aplicación corresponden al mismo árbol de código validado. El commit de documentación añade únicamente evidencia y el contrato de transición pendiente.

## Cambio de contrato: alta de oportunidad (2026-12-11)

El procedimiento `crm.createDeal` ahora exige `stage`, `amount` y `currency` explícitos; ya no aplica los valores `lead`, `0` ni `CHF`. Un cliente que llame sin esos campos recibe BAD_REQUEST. Los clientes del repo (formulario común y router sectorial) ya los envían. Debe comprobarse en el ensayo con ambos SHA antes del corte (OQ-004).
