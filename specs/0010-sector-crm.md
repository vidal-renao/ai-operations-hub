# 0010 — CRM multiempresa por sector

**Status:** APPROVED para las decisiones confirmadas del propietario el 2026-11-29. Las preguntas marcadas como pendientes requieren respuesta antes de implementar su comportamiento.
**Supersedes:** el proveedor Entra de 0009, ADR-006 y el acceso multiempresa de un mismo usuario en la primera versión. Ver ADR-007.

## Alcance confirmado

| ID | Requisito |
|---|---|
| FR-CRMSEC-01 | La primera versión atiende hoteles y alojamientos, inmobiliarias y servicios informáticos/MSP. |
| FR-CRMSEC-02 | La identidad de usuario se gestiona con Supabase Auth. |
| FR-CRMSEC-03 | Un usuario pertenece a una sola empresa en la primera versión. |
| FR-CRMSEC-04 | La experiencia CRM se adapta al sector de la empresa dentro de la plataforma multiempresa. |
| NFR-CRMSEC-01 | Cada lectura y escritura comprueba pertenencia y permisos. Los datos de otras empresas permanecen inaccesibles. |
| NFR-CRMSEC-02 | Los agentes consultan las decisiones funcionales pendientes al propietario y registran sus respuestas antes de implementar. |

## Estado del código existente

Existen plantillas hotel, real_estate e it_msp. La base común y el alcance ampliado de los tres CRM están implementados localmente según `0011-crm-delivery.md`, con API, UI, permisos y pruebas de integración sobre PostgreSQL efímero. La conexión al proyecto Supabase compartido, la recuperación del baseline y la validación remota siguen pendientes; este documento no declara disponibilidad de producción.

## Funciones candidatas por concretar

- Hoteles, huéspedes, empresas y agencias, preferencias y seguimiento de solicitudes o estancias.
- Inmobiliarias, propietarios e interesados, inmuebles, visitas y operaciones.
- IT/MSP, empresas y contactos, contratos, tickets, activos y renovaciones.

Estas funciones proceden de la propuesta inicial. Los campos y estados confirmados están concretados en `0011-crm-delivery.md`; automatizaciones, integraciones externas y facturación completa permanecen fuera de esta fase.

## Decisiones pendientes

1. Confirmado por el propietario. Cada empresa se registra y elige su sector.
2. Confirmado por el propietario. Se utilizará el proyecto Supabase compartido existente. La conexión y la copia local siguen pendientes de configuración.
3. Campos mínimos y etapas de cada CRM, y acciones que requieren intervención humana.

El propietario confirmó la opción «Ambas — autorregistro de empresas y Supabase compartido». El formulario de alta solicita el nombre de empresa y uno de los tres sectores. La empresa nueva se crea para la identidad verificada, con un rol Owner limitado a su empresa. El reintento conserva la asignación y el sector originales. Los módulos por defecto de hotel e IT/MSP se reutilizan de la configuración existente. Inmobiliaria comienza con el módulo CRM. Los flujos específicos de negocio siguen pendientes de concretar.

## Pruebas de aceptación previstas

- Un usuario autenticado obtiene únicamente los datos de su empresa, aunque modifique el slug o un ID de otra empresa.
- Un usuario sin empresa asignada no recibe permisos de propietario.
- La sesión inválida o caducada se rechaza antes de consultar datos de negocio.
- Cada empresa accede al CRM de su sector según configuración aprobada.
- Las pruebas de empresa única se completan con el rol efectivo de PostgreSQL y una migración revisada.

## Tareas en orden

1. Registrar decisiones y actualizar el plan de agentes al proveedor Supabase.
2. Confirmar alta de empresas y ubicación del esquema. Recuperar una copia reproducible de desarrollo.
3. Proponer y revisar vinculación de identidad, pertenencia única y permisos antes de migrar SQL.
4. Implementar autenticación y autorización en las entradas HTTP, tRPC, server actions y páginas con datos. Validar con TDD e integración.
5. Concretar campos y flujos del MVP con el propietario y añadir la configuración inmobiliaria correspondiente.
6. Implementar los CRM por tareas y validar en Vercel Preview antes de la revisión de producción.
