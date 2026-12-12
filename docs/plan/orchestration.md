# Orquestación del desarrollo con el harness VIDAL

Plan actualizado el 2026-11-29 a partir de la auditoría y de las decisiones del propietario. Supabase Auth y los tres sectores de `../../specs/0010-sector-crm.md` sustituyen al plan Entra anterior. Alcance de esta fase en H-05 a H-09 de `../tasks/phase-1.md`.

## Responsables y separación de trabajo

| Responsable | Trabajo | Entregable y condición de salida |
|---|---|---|
| Agente coordinador | Priorizar, asignar archivos, revisar cambios y ejecutar integración | Evidencia de pruebas, plan y memoria actualizados. |
| Agente de identidad | Revisar 0009 y preparar autenticación y autorización | Login, sesión revocable y rechazo de acceso a otra empresa en cada entrada. Primero revisión técnica, después implementación y prueba con proveedor. |
| Agente de datos | Recuperar migraciones, validar esquema hub y roles | Base local reconstruible, migraciones revisadas y prueba de aislamiento con el rol real. |
| Agente de aplicación | Corregir fronteras HTTP y después funciones del producto | Test que falla, parche mínimo y regresión correcta para cada tarea. |
| Agente revisor | Revisar seguridad de SQL/RLS y cambios de identidad | Informe de diferencias, pruebas y problemas pendientes antes de integrar. |
| Propietario | Aportar configuración segura, casos reales y decisiones de producto | Gate 0, alcance de aprobación humana y Gate 1. Corte de autenticación conforme a T-1054. |

Desde 2026-12-12, las funciones de esta tabla son roles disponibles, no agentes obligatoriamente activos. Un principal coordina por defecto; máximo dos subagentes reales simultáneos salvo excepción expresamente aprobada y justificada. Aplicar esfuerzo y consumo según AGENTS.md y la guía central fijada. Cada delegación identifica requisito, objetivo, rutas, límites de escritura, QA y evidencia; evitar solapamientos y aislar worktrees cuando corresponda. No simular independencia. Las modificaciones de dependencias y lockfile las serializa el coordinador. Cada tarea incluye el requisito FR/NFR original y el identificador EARS correspondiente. La delegación requiere autorización del propietario, concedida para esta fase.

## Entornos y cuentas

| Servicio | Uso en el plan | Evidencia actual y requisito pendiente |
|---|---|---|
| GitHub | Código, revisión de cambios y CI | La lectura Git de ai-operations-hub funciona. La API con gh devolvió Forbidden. No demuestra falta de cuenta o de acceso Git. Antes de automatizar PR, diagnosticar permiso y destino api.github.com en este entorno. |
| Supabase local | Migraciones, seed de datos sintéticos y pruebas destructivas de desarrollo | Docker está disponible aquí y no hay servicios Supabase ejecutándose. No se conoce la ubicación de la instancia local del propietario. La configuración del repo especifica PostgreSQL 17 mientras los documentos indican 16. Confirmar versión del origen al recuperar el esquema. |
| Supabase remoto | Fuente del esquema existente y futura base de staging/producción | Falta una conexión configurada en esta máquina. El proyecto documenta una instancia compartida con otras aplicaciones. Los cambios deben limitarse a hub y seguir una revisión SQL. |
| Vercel Preview | Validar el comportamiento web integrado con una base de desarrollo/staging | El propietario tiene cuenta. Falta confirmar el proyecto vinculado y su configuración por entorno. Configurar la raíz apps/web y probar callback de identidad en el dominio elegido. |
| Vercel Production | Publicación tras pruebas y revisión humana | Gate 1 y T-1054 cuando se cambie autenticación. Credenciales de producción separadas de Preview. |
| Supabase Auth | Identidad confirmada por el propietario en ADR-007 | Confirmados autorregistro y proyecto compartido. Pendiente configurar las conexiones. Un usuario pertenece a una sola empresa en esta fase. |

Las variables de las cuentas se revisaron por nombre y presencia. La configuración de la máquina no declara bindings de Supabase, Vercel o Entra. Las credenciales se introducen mediante los mecanismos seguros de la plataforma. La existencia de una cuenta no confirma una sesión o autorización de esta máquina.

## Orden de ejecución y validación

1. Preparar una copia de desarrollo con el SQL original y datos sintéticos. El historial Git disponible tiene 78 commits y no contiene migraciones SQL. Obtener el esquema de la instancia local del propietario o una exportación de hub del remoto con acceso autorizado. Recuperar también triggers, políticas y constraints. Los scripts actuales db:migrate y rls:apply no reconstruyen estos objetos.
2. Auditar SQL y roles. Separar el rol de consultas de aplicación del acceso privilegiado de sesiones y runner. Probar con el rol real que un usuario de A no puede consultar ni modificar datos de B. Elegir PostgreSQL y extensiones compatibles con el origen. Conectar la copia de desarrollo y ejecutar seed y rls-check.
3. Implementar identidad Supabase con TDD según 0010 y ADR-007. Verificar sesión en servidor y vincular el identificador estable con hub.user. Resolver su única empresa mediante hub.membership y sus permisos mediante hub.role. Revisar unicidad y datos existentes antes de cualquier migración. Autorizar la empresa realmente solicitada en routers tRPC, Copilot SSE, server actions y lecturas RSC. Un cambio aislado del layout no cubre todas estas entradas.
4. Completar las correcciones de aplicación y dependencias. El agente de aplicación ya trabaja en H-08 con Zod y pruebas del handler Copilot. Mantener casos malformados y flujo SSE válido. Revisar después XLSX, Vitest/tinypool y el resto de avisos según exposición. Las actualizaciones mayores conservan pruebas de consumidores.
5. Integrar y comprobar. Instalación congelada, tipos, ESLint, Vitest, RLS, build y pruebas de login/empresa con servicios reales. Las pruebas con mocks registran cobertura de contrato. Las pruebas integradas requieren base y proveedor configurados. Resolver el bloqueo de Google Fonts antes del build.
6. Preparar Preview en Vercel con variables propias. Verificar acceso, login, pertenencia, tickets, documentos, agente y runner según la fase. Conectar CI a una base de pruebas designada antes de permitir su seed. El workflow actual ejecuta db:seed sobre su DATABASE_URL.
7. Presentar resultados y rollback para Gate 1 y T-1054. Publicar únicamente tras la aprobación correspondiente. Registrar resultados y commit en las tareas cuando pnpm verify esté completo.

## Configuración de identidad prevista

Supabase Auth queda confirmado. Se requieren `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `APP_URL`, con los orígenes y redirecciones aprobados en el proyecto seleccionado. `SUPABASE_SERVICE_ROLE_KEY` se usa solo en servidor para operaciones administrativas autorizadas y almacenamiento. `DATABASE_URL` corresponde al rol de aplicación sin SUPERUSER/BYPASSRLS. `DATABASE_SERVICE_URL` separa identidad, alta, seed y cron con su rol de servicio. El tratamiento de `ACCESS_KEY` durante el cambio se revisará antes del corte a producción. Las variables Entra y AUTH_SECRET del plan anterior dejan de ser requisitos.

El propietario confirmó autorregistro y proyecto Supabase compartido. El alta requiere identidad validada en servidor. La persona que registra una empresa nueva recibe el rol Owner de esa empresa.

Para Document Intelligence se necesitan además `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, conforme al código existente. Los tests con proveedores de IA utilizan sus claves propias cuando se ejecutan.

## Ejecución iniciada en esta sesión

- Coordinador verificó lectura Git, estado de bindings, Docker e historial SQL. La API GitHub y la base remota siguen pendientes de acceso operativo.
- Agente de identidad completó una revisión de solo lectura. Identificó todas las entradas de autorización y los requisitos externos descritos arriba.
- Agente de aplicación implementó H-08 limitado a validación HTTP del Copilot. Nueve casos fallaban antes del parche y las 17 pruebas del handler pasan después. El coordinador revisó los cambios y ejecutó la suite completa.

Este plan se mantiene junto a `../../MEMORY.md`. Las fases bloqueadas por servicios externos conservan su estado pendiente mientras avanzan las tareas independientes.

## Base de autenticación implementada

Registro y login con correo y contraseña, confirmación PKCE, selección de los tres sectores, alta transaccional de empresa y cierre de sesión están implementados localmente. Las páginas con datos, tRPC, Copilot y marketplace comprueban sesión y permisos antes de datos. Las pruebas locales de PostgreSQL 16 comprueban concurrencia, rollback tardío por auditoría, constraints y lecturas/escrituras cruzadas bajo RLS. El fixture temporal cubre auth e ITSM. Quedan la recuperación de la línea base SQL y la validación integral con Supabase remoto, su correo y configuración.

## Entrega CRM y herramientas de pruebas

El propietario aprobó el alcance ampliado para los tres sectores en 0011 y delegó el orden. Se eligió IT/MSP, inmobiliarias y hoteles, con base común previa. Los agentes separaron esquema/consultas/migración, páginas/formularios y revisión de seguridad, mientras el coordinador integró API y PostgreSQL real.

La primera entrega común implementa contactos y empresas cliente con búsqueda, paginación, alta, consulta, edición y asociación limitada al mismo tenant. La migración014 añade las dos tablas y políticas. Los privilegios del runtime se configuran explícitamente para el rol inspeccionado. Gestionar CRM implica consultar CRM, mientras lectura conserva el alcance de consulta, según la elección técnica delegada por el propietario.

Vitest 4.1.12 y Vite 6.4.5 sustituyen el ejecutor anterior y su configuración workspace. La auditoría de dependencias queda sin avisos críticos y sin Tinypool. Las incidencias altas/moderadas del resto de dependencias siguen en H-07. El parser XLSX requiere conservar formato, fórmulas y CSV al remediarlo.

## Actualización documental 2026-12-12
La fase INT-01–08 no activa agentes ni servicios. El seed de CI usa DATABASE_SERVICE_URL; destino no verificado, no ejecutar. Los registros anteriores son históricos, no prueba de disponibilidad actual. OQ-003 sigue abierta. La integración técnica (INT-09–15) requiere aprobación separada.
