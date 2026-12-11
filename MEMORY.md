# Estado vigente de AI Operations Hub

## Dependencias vulnerables, 2026-12-11

Overrides en `package.json` raíz corrigen las alertas Dependabot salvo `zod` (3.25.76) y `xlsx` (0.18.5, sin versión corregida en npm). `drizzle-orm` sube a 0.45.4 y `drizzle-kit` a 0.31.x (`pnpm audit` ya no lista drizzle). Antes, el mensaje de `DrizzleQueryError` (SQL y parámetros) se filtra: `errorFormatter` en `apps/web/src/server/trpc.ts` lo sustituye por `Internal server error` y elimina el stack; `lib/public-error.ts` impide guardarlo en `document.error` y en los pasos del agente; `packages/workflow/src/engine.ts` lo reemplaza en el paso y en el error de la ejecución. Pruebas: `server/trpc-errors.test.ts` (respuesta HTTP real), `process.test.ts`, `workflow.test.ts`, `log.test.ts` y `packages/db/src/query-error.test.ts`, que fija el contrato de drizzle: mensaje `Failed query:` y SQLSTATE en `cause`, que leen `hotel-crm.ts` y `book/[hotelSlug]/actions.ts`. `HubDb` pasa a `PgDatabase<PostgresJsQueryResultHKT, schema>` porque `drizzle()` añade `$client` y las transacciones no. Las pruebas de SQL normalizan solo el prefijo de esquema de las columnas (`test-support/sql.ts`); los predicados de tenant se comprueban igual. Pasaron tsc, ESLint, 957 pruebas (28 omitidas) y `next build`. Las alertas en GitHub se cierran al integrar en `main`. Validación local con drizzle 0.45.4: PostgreSQL 17.12 desechable (baseline + migraciones 023–031), semilla idempotente (dos pasadas), `rls-check` correcto, `vitest` con base real 979 pruebas correctas y 6 omitidas, y los 5 recorridos de `crm-rehearsal.integration.test.ts` (CRM común, MSP, inmobiliaria, hotel) correctos. Pendiente: Supavisor en Preview.

## Decisión de compatibilidad CRM del 2026-12-09

El propietario aprobó OQ-004, opción A: evolución aditiva que permita operar durante el corte al CRM de Production y al CRM sectorial. Confirmó nombre y apellidos separados para contactos y empresa, etapa, importe y moneda explícitos para oportunidades. Aplicado localmente: `CreateDealInput` y el formulario de alta ya no infieren etapa (`lead`) ni importe (`0`); ambos son obligatorios en la creación. Suite web completa: 656 pruebas correctas, 6 omitidas. Sin commit. El inventario de diferencias de `crm_account`, `crm_contact` y `crm_deal`, y las pruebas exigidas para ambos SHAs, constan en `docs/plan/crm-reconciliation.md`. Las reglas de borrado, la implementación aditiva y el ensayo con ambos SHAs siguen pendientes. No se ha aplicado SQL remoto ni promovido Production; Gate 0, Gate 1 y T-1054 siguen abiertos.

## Validación gratuita y preparación de corte CRM

`feat/crm-cutover-rehearsal` parte de `02c72fb`. El cambio `5bd95cf` integra el baseline Pg17, los grants runtime y los lotes separados con ledger SHA-256. `2c1946f` hace dinámicas las rutas de inicio y conserva el origen de las cookies PKCE mediante `APP_URL`. El ensayo local reprodujo instalación congelada, build, preflight de 38 tablas declaradas, RLS con login dedicado y `pnpm verify` con 847 pruebas correctas y una omitida.

Chrome completó el registro con Mailpit, PKCE, alta de tres empresas, login/logout, aislamiento UI/API y los recorridos de CRM común, MSP, inmobiliaria y hotel con datos sintéticos. También pasó Storage firmado con vínculo CRM y la denegación de escritura a roles de lectura de cada sector. `f047717` alinea los menús internos de MSP y hotel con los permisos existentes. El paquete documenta un backup y restauración de `hub`, los lotes y rechazos de repetición, el rollback precommit y la compensación del demo poscommit. La validación autenticada en Preview, `POOLER_HOST` y los gates externos de corte siguen pendientes. [Evidencia y procedimiento](./docs/plan/crm-reconciliation.md)

## Continuación de la entrega CRM desde 02c72fb

El ensayo aislado recuperó el DDL real de `hub` mediante el MCP autenticado y restauró 22 tablas en PostgreSQL 17.6 con datos sintéticos. Pasaron los deltas 013–022 y se preparó el delta 023 para limitar los grants de los CRM y proteger la conexión runtime. Se reprodujeron y corrigieron la resolución de organización previa al contexto de tenant, el cast del contexto vacío y la comparación de formatos `numeric` en el preflight del esquema.

Pasaron `pnpm db:baseline` y `pnpm verify` con 846 pruebas correctas, una omitida y RLS ejecutada con el login runtime. Los routers de CRM común, IT/MSP, inmobiliaria y hotel pasaron con datos PostgreSQL sintéticos. El ensayo atómico de 013–023 y la compensación del demo se registran en [Reconciliación del esquema hub y entrega CRM](./docs/plan/crm-reconciliation.md). El Preview remoto sigue bloqueado por `POOLER_HOST` en la conexión de servicio y por falta de una base aislada, cuya creación en Supabase requiere confirmación de coste. La validación del Preview remoto y Gate 1 y T-1054 siguen pendientes. Las acciones en el proyecto compartido y Production fueron de lectura.

## Estado documentado el 2026-11-29

## Confirmado por el propietario

Supabase Auth, autorregistro con selección de sector, proyecto Supabase remoto compartido, un usuario vinculado a una empresa y sectores IT/MSP, inmobiliarias y hoteles. El propietario delegó el orden y se eligió IT/MSP → inmobiliarias → hoteles. Aprobó el alcance ampliado de `specs/0011-crm-delivery.md`. Las reglas de negocio pendientes se consultan antes de implementar. También delegó la elección segura de permisos CRM y se decidió que gestionar incluye consultar CRM.

## Implementado y verificado localmente

- Login, registro, callback PKCE, alta de empresa y guards de identidad, pertenencia y permisos. Runtime y servicio usan conexiones separadas. El inicio elige una sección permitida y muestra feedback cuando el rol carece de destinos accesibles.
- CRM común de contactos, empresas, oportunidades y tareas con búsqueda, paginación, alta, detalle, edición y asociaciones limitadas al mismo tenant. Los recordatorios muestran fechas, sin avisos automáticos. Los cuatro tipos muestran actividad paginada y vínculos a documentos existentes. Formularios SSR, API Zod y ES/EN. Gestionar CRM incluye consultar.
- Deltas SQL 013–022 preparados para identidad, CRM común y los tres sectores, incluida la conversión segura del tenant demo Legal a inmobiliaria, con FK compuestas, políticas RLS forzadas y guardas de negocio en la base donde proceden. Requieren el baseline original antes de aplicación remota. `db:migrate`, `db:push` y `rls:apply` fallan explícitamente hasta recuperar y revisar ese baseline; `db:baseline` ofrece un preflight estructural de solo lectura.
- Módulos separados `msp_crm` y `real_estate` y módulo hotel existente. IT/MSP incluye contratos, SLA configurado, presupuestos de importe exacto, activos de cliente y mantenimiento programado. Inmobiliaria incluye inmuebles, interesados, coincidencias, visitas, ofertas y operaciones. Hotel incluye huéspedes, habitaciones, solicitudes/reservas y política de ocupación configurable. Los tres tienen API/UI local y pruebas de integración PostgreSQL por grupos.
- El seed demo inicial refleja los tres sectores aprobados: Grand Vista Hotel, NovaTech IT/MSP y Horizon Realty. El módulo legal permanece registrado para compatibilidad, pero ya no se provisiona como tenant demo ni se incluye en la verificación de tickets.
- Regresiones PostgreSQL 16 efímeras por grupos con fixture auth/ITSM y deltas 013–021 aplicables a cada flujo. Pasan CRUD por routers, RLS con rol runtime sin BYPASSRLS, FK entre empresas, moneda exacta y carreras de configuración, solapamiento de habitaciones incluso con concurrencia, vínculos de documentos y rollback tras fallo de auditoría. El delta 022 se probó en fixture mínimo PostgreSQL 16: conversión y fallo en segunda ejecución; no se ha probado contra el baseline real. Estas fixtures no reconstruyen el baseline original completo.
- Vitest 4.1.12 y Vite 6.4.5 instalados con lock congelado. Tinypool retirado. La auditoría del registro devuelve cero críticos, 34 incidencias altas y 12 moderadas restantes de otras dependencias. XLSX sigue pendiente de remediación; el CDN oficial está bloqueado en el runtime actual y los dominios se añadieron al borrador de entorno para revisión/publicación.
- Logs y respuestas de Copilot/workflows saneados, incluidos errores históricos mostrados en UI, para no exponer texto crudo de excepciones.
- Documentos valida el tamaño real descargado mediante el validador existente antes de extracción/IA. Diez pruebas cubren límites existentes, vacío, tipo/extensión, MIME y costes.
- Public Sans e IBM Plex Mono se sirven desde fuentes originales locales con licencias y SHA-256 en apps/web/src/app/fonts. Se preservan familias y pesos. El build de producción pasa y la prueba con next start sirve login/registro en español y las tres fuentes desde CSS con sus hashes originales. La API anónima devuelve 401. El servidor de prueba se detuvo.
- Verificación final local de esta sesión: TypeScript, ESLint, 839 pruebas correctas y una integración Claude omitida; build de producción exit0. La prueba HTTP de producción sirvió login/registro 200, rechazó API anónima con 401 y protegió rutas sectoriales. Todos los servidores de prueba se detuvieron. `pnpm verify` pasa typecheck/lint/test y se detiene solo en RLS por `DATABASE_URL` y `DATABASE_SERVICE_URL` ausentes.

## Bloqueos comprobados

La inspección final del runtime sigue sin bindings Supabase/DB. Tampoco existen .env.local raíz ni apps/web/.env.local. Faltan NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, APP_URL, DATABASE_URL runtime y DATABASE_SERVICE_URL. Falta recuperar y revisar la línea base del esquema compartido antes de migrar y validar Supabase completo. El proyecto local de pruebas no sustituye esa línea base. Correo real, datos reales y publicación permanecen pendientes.

El borrador del entorno contiene los requisitos de variables y las instrucciones de inicio. Sus destinos personalizados incluyen el proyecto Supabase documentado y `cdn.sheetjs.com`/`docs.sheetjs.com` para revisar el parser seguro. Google Fonts se retiró porque el build usa fuentes locales. Guardar el borrador no aplica configuración ni publica.

## Continuación

Leer AGENTS.md, specs/0010-sector-crm.md, specs/0011-crm-delivery.md, ADR-007 y docs/tasks/phase-1.md. Recuperar el baseline de `hub`, comprobar roles reales y probar Supabase Auth, Storage, correo y RLS remoto cuando el entorno tenga bindings válidos. Mantener valores de credenciales fuera de memoria y logs. El código local está publicado en `feat/crm-delivery` (commit `f51e261724e61c92164004e76cc1317f29527bdf`); la verificación completa y la integración remota siguen bloqueadas hasta disponer del baseline y de los bindings de Supabase.

---

# Registro histórico de las sesiones anteriores

Las notas siguientes describen estados anteriores y se conservan para trazabilidad. Las referencias a Entra, modo demo o preguntas ya respondidas no son el estado vigente.

# Memoria de AI Operations Hub

## Estado de integración local, 2026-12-09

`feat/crm-integration` fusiona el CRM desplegado en `main` con el CRM sectorial ensayado. Mantiene los procedimientos y campos del contrato anterior y añade procedimientos anidados, tareas, documentos y flujos IT/MSP, inmobiliaria y hotel. Las migraciones aditivas 023–030 se probaron sobre una copia PostgreSQL 17 del esquema de 25 tablas; el backfill de un contacto anterior produjo el nombre esperado. La semilla de NovaTech activa `msp_crm`. Pasaron TypeScript, ESLint, 962 pruebas con una base PostgreSQL fresca (6 omitidas), cinco pruebas de CRM y el chequeo RLS con rol runtime sin BYPASSRLS. Los tres detalles comunes vuelven a mostrar actividad y documentos. El primer CI reveló pruebas heredadas que asumían un runtime con BYPASSRLS; se corrigieron para usar servicio solo al preparar fixtures.

Supabase compartido, Vercel Preview y Production no se modificaron. Para promover se necesita un backup remoto restaurado, conexiones separadas verificadas, ejecutar migraciones después de una nueva inspección, Preview autenticada y los gates registrados en `docs/plan/crm-reconciliation.md`. El entorno Cloud de esta sesión no contiene credenciales de base ni conectores Vercel/Supabase; `POOLER_HOST` del Preview anterior sigue siendo un bloqueo hasta verificar y sustituir el valor real. No usar `postgres` como rol runtime.

Actualizada el 2026-11-29. Base auditada `f738960`. Harness de referencia `vidal-renao/vidal-harness-template` en `f338d6f0e8a7b960ea76a437d2a45d5cd8883110`.

## Contexto de trabajo

El propietario ha solicitado aplicar su harness para revisar, auditar y mejorar este proyecto existente. Las especificaciones de `/specs` y los ADR conservan autoridad sobre el producto. El plan activo de esta revisión es `docs/tasks/phase-1.md`.

## Resultados locales

- Reproducida redirección externa en POST /api/gate con barra inversa, tabulador y salto de línea. Tres pruebas fallaban antes del parche. Nueve pruebas de la ruta pasan después.
- Next.js actualizado de 15.5.27 a 15.5.29. El segundo análisis de dependencias devuelve cero avisos de Next.
- Typecheck, ESLint y 228 pruebas pasan. Una prueba opcional de Claude se omite por falta de credencial.
- `pnpm verify` falla en rls-check por falta de DATABASE_URL. El build falla por bloqueo del proxy al descargar Google Fonts.
- Autenticación sigue en modo demo. No hay prueba actual de aislamiento en la base de datos ni validación de producción en esta auditoría.

## Gates

- [ ] Gate 0, casos reales anonimizados validados por el propietario.
- [ ] Gate 1, MVP y pruebas revisados por el propietario antes de producción.
- [ ] Corte SSO autorizado según T-1054 cuando corresponda.

## Continuación

Leer `AGENTS.md`, `docs/spec/ears.md`, `docs/plan/architecture.md`, `docs/tasks/phase-1.md` y el informe de auditoría. Empezar por las tareas pendientes de seguridad. No inferir tareas terminadas a partir de la antigüedad de un documento o de una casilla. Ejecutar `pnpm verify` con una base de datos de desarrollo autorizada cuando esté disponible. Mantener valores de credenciales fuera de memoria y documentación.

## Orquestación autorizada por el propietario

El propietario declara cuentas GitHub y Vercel, y Supabase local/remoto. Solicitó organizar agentes para desarrollar el proyecto. Se delegaron una revisión de identidad de solo lectura y la implementación de la frontera HTTP del Copilot. El plan de responsables, entornos, dependencias y criterios de salida está en `docs/plan/orchestration.md`.

- Copilot valida con Zod antes de DB/IA. Nueve casos fallaban antes del parche y las 17 pruebas del handler pasan después. La integración conserva el contrato SSE y el ledger con mocks.
- La suite global actual tiene 245 pruebas correctas y una integración opcional omitida. Typecheck y lint pasan. La verificación completa sigue fallando por falta de DATABASE_URL en rls-check.
- La lectura Git de main funciona. La API GitHub con gh devuelve Forbidden. No se ha comprobado permiso de escritura ni vinculación Vercel desde esta máquina.
- Docker disponible y sin servicios locales en ejecución. No hay migraciones SQL en los 78 commits del historial disponible. `supabase/config.toml` fija PostgreSQL 17 y la documentación indica 16. Confirmar el origen antes de crear la copia local.
- Preguntas enviadas al propietario sobre disponibilidad de Entra y ubicación del esquema local/remoto. Tener cuentas de servicio no configura automáticamente las credenciales de esta máquina.
- Revisión de identidad confirma que la pertenencia debe comprobarse en tRPC según input, Copilot SSE, server actions y RSC. Persistencia Auth.js pendiente, con hash de tokens y unicidad de identidad según 0009.

## Decisiones nuevas del propietario

El 2026-11-29 el propietario descartó Microsoft Entra y confirmó Supabase Auth, un usuario vinculado a una sola empresa en la primera versión, y hoteles, inmobiliarias e IT/MSP como sectores iniciales. El contrato actual es `specs/0010-sector-crm.md`, con ADR-007. El propietario pide consultar las dudas y no decidir reglas funcionales por cuenta de los agentes.

Se preguntó por invitación frente a autorregistro y por Supabase dedicado/compartido/local primero. La respuesta «2» es ambigua entre ambas preguntas. Se pidió aclararla y no se ha aplicado a ninguna de esas decisiones.

## Autorregistro y base Supabase implementados

El propietario respondió «1» a la pregunta con opción «Ambas — autorregistro de empresas y Supabase compartido». Quedan confirmadas ambas decisiones y ya sustituyen las dudas anteriores.

Se implementaron login, registro, confirmación PKCE, selección de sector y alta de empresa para una identidad Supabase verificada, además del cierre local de sesión. La persona que registra una empresa recibe Owner dentro de su empresa. Hotel e IT/MSP reutilizan módulos existentes. Inmobiliaria tiene una plantilla inicial con CRM. Las pantallas y flujos CRM de negocio todavía requieren definición e implementación.

Las entradas de datos SSR, tRPC, Copilot y la acción marketplace comprueban sesión, pertenencia y permisos. El middleware admite sesiones Supabase verificadas. Una ACCESS_KEY no concede permisos de propietario. DATABASE_SERVICE_URL es obligatoria y separa identidad, alta y cron del runtime DATABASE_URL, que debe estar sometido a RLS. Las conexiones remotas validan certificados.

La migración 013 es un delta transaccional, reflejado en Drizzle, con unicidad de identidad Supabase, una membresía por usuario y FK empresa/rol. Requiere recuperar el esquema original, revisar duplicados y probar antes de aplicar en el remoto compartido.

La validación actual incluye 345 pruebas correctas y una integración Claude omitida, más TypeScript y ESLint. Se ejecutó un PostgreSQL 16 efímero con un fixture auth/ITSM generado desde los esquemas. Se validaron registros simultáneos idempotentes, resolución de identidad, RLS con rol runtime real, bloqueo de IDs ajenos, constraints de pertenencia y rollback por fallo tardío de auditoría. El contenedor se detuvo. El fixture no valida todas las migraciones originales ni servicios Supabase. GET /login y /register funcionan en Next dev, /setup redirige sin configuración y las APIs anónimas responden 401.

Se guardó un borrador de entorno con start_skill en español y requisitos de NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, APP_URL, DATABASE_URL, DATABASE_SERVICE_URL y SUPABASE_SERVICE_ROLE_KEY. La allowlist propuesta añade focgfmhgfmhmcbywwsej.supabase.co y conserva los dos dominios de Google Fonts. Guardar borrador no aplica ni publica. Faltan valores y pruebas del proyecto remoto, incluido el allowlist de APP_URL/auth/callback en Supabase sin sustituir ajustes de otras apps.

La última instalación congelada, TypeScript, ESLint y las 345 pruebas correctas se repitieron tras integrar todos los agentes. Una prueba Claude sigue omitida. `pnpm verify` falla únicamente al llegar a RLS por ausencia de DATABASE_URL y DATABASE_SERVICE_URL. Seed exige servicio. El red-team comprueba el rol runtime real y un control positivo de lectura de su propia empresa. El build de producción volvió a fallar en la descarga de Google Fonts. Las pruebas web se realizaron antes de detener el servidor dev. La revisión adicional detectó y corrigió la convivencia del gate con Supabase y añadió transacción explícita al delta SQL.

## Revalidación de feat/crm-cutover-rehearsal

La rama y GitHub coincidían al partir de `8a0aa1a179b35ca45d15251e6a6a2827e993f30e`. La lectura del proyecto Supabase compartido encontró 25 tablas en `hub`, frente a 22 en la copia revisada. Tres tablas CRM divergentes siguen siendo parte del código de Production `main/449d8a3dabef93419084eb569fbfa9792497e49e`. El renderizador de corte ahora detecta las colisiones en el preflight de solo lectura y vuelve a comprobarlas bajo lock antes de escribir el ledger. Se reprodujo el fallo anterior en PostgreSQL 17 local y se confirmó que ambas guardas conservan el esquema y los datos.

`pnpm install --frozen-lockfile --offline`, `pnpm db:baseline`, `pnpm verify` y `pnpm build` pasaron. TypeScript, ESLint y RLS pasaron dentro de `verify`, con 850 pruebas correctas, incluida la integración PostgreSQL, y una prueba opcional omitida. También pasaron el login runtime directo, el rollback estructural, la conversión 022 por separado, la compensación poscommit, la comparación de 11 SHA-256 y la restauración de un backup local de `hub` en otra base. Véase `docs/plan/crm-reconciliation.md` para resultados y comandos.

OQ-004 recoge el contrato de transición pendiente entre el CRM de Production y el aprobado para los tres sectores. También quedan pendientes un respaldo remoto recuperable, el host y las dos conexiones verificadas para Preview, Preview autenticada, Gate 0, Gate 1 y T-1054. Producción, la base compartida y el demo remoto conservaron el estado observado.

Chrome completó ocho comprobaciones sobre el build local con Auth, PKCE, Storage, CRM común, IT/MSP, inmobiliaria y hotel. Los roles de consulta mantuvieron acceso de lectura y se rechazaron escrituras y accesos cruzados. Cron respondió 200 con estado `down`, con el scheduler externo fuera del laboratorio. El cambio de código publicado se identifica por `00067b9`.
