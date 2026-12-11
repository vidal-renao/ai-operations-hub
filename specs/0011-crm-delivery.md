# 0011 — Entrega de CRM para los tres sectores

**Status:** APPROVED por el propietario el 2026-11-29 mediante la opción de preparar el alcance ampliado para los tres sectores.
**Extends:** 0010 y ADR-007. Continúan Supabase Auth, autorregistro, proyecto compartido y una empresa por usuario.

## Orden confirmado

El propietario delegó el orden. Se empieza por IT/MSP aprovechando ITSM, después inmobiliarias y después hoteles. La base común se implementa una vez y se utiliza en los tres sectores. Las diferencias se representan mediante módulos y configuración, respetando NFR de ausencia de ramas por industria.

## Alcance aprobado

| Área | Funciones |
|---|---|
| Base común | Contactos y empresas con nombre, correo, teléfono y notas, oportunidades comerciales, tareas y recordatorios, documentos vinculados e historial de actividad. |
| IT/MSP | Contratos y renovaciones, tickets con SLA, activos por cliente, mantenimiento programado y presupuestos. |
| Inmobiliarias | Fichas de inmuebles, propietarios e interesados, búsqueda por presupuesto y preferencias, agenda de visitas, ofertas y seguimiento de operaciones. |
| Hoteles | Perfiles de huéspedes, empresas y agencias, solicitudes y presupuestos, reservas sencillas, preferencias de estancia y seguimiento posterior. |
| Segunda fase | Facturación completa, portales externos, conexiones con plataformas de reservas y automatizaciones. |

## Primera entrega de la base común

- **FR-CRMCORE-01** Cada empresa puede listar, buscar por nombre/correo/teléfono, consultar, crear y editar sus empresas cliente y contactos.
- **FR-CRMCORE-02** Los registros tienen nombre, correo, teléfono y notas. El nombre identifica el registro y es obligatorio. El resto de los datos puede quedar vacío. Un contacto puede vincularse opcionalmente a una empresa cliente de la misma empresa tenant.
- **FR-CRMCORE-03** Los usuarios con `crm.record.view` pueden consultar. Crear y editar requieren `crm.record.manage`. Gestionar incluye consultar registros CRM. La lectura mantiene el acceso de consulta. Los formularios y sus APIs aplican los mismos permisos.
- **NFR-CRMCORE-01** Todas las consultas filtran el tenant explícitamente además de RLS. Las relaciones entre contacto y empresa cliente quedan limitadas al mismo tenant mediante FK compuesta.
- **NFR-CRMCORE-02** Cada creación o modificación y su auditoría se escriben en la misma transacción, con la identidad de la sesión verificada. Los logs contienen identificadores y metadatos operativos.
- **NFR-CRMCORE-03** Las listas se paginan con orden estable. El selector de empresa asociada permite las opciones del propio tenant sin truncarlas silenciosamente.
- **NFR-CRMCORE-04** Entradas y salidas API se validan con Zod. Los textos de interfaz tienen traducción ES/EN.
- **NFR-CRMCORE-05** El historial de empresas cliente, contactos, oportunidades y tareas muestra sus eventos de creación y edición, fecha UTC y actor verificado, paginado y filtrado por tenant y registro. No expone el payload del log de auditoría en la vista CRM.

## Fases de implementación

1. Contactos y empresas cliente, consultas aisladas, auditoría, API y formularios.
2. Oportunidades, tareas/recordatorios, documentos vinculados e historial, concretando etapas y reglas pendientes antes de implementarlas.
3. IT/MSP, reutilizando tickets y completando las funciones sectoriales aprobadas.
4. Inmobiliarias, con inmuebles, interesados, visitas, ofertas y operaciones.
5. Hoteles, con huéspedes, solicitudes, presupuestos, reservas sencillas y seguimiento.
6. Validación integrada y revisión del propietario antes de producción.

## Reglas IT/MSP confirmadas posteriormente

- Cada contrato permite elegir el modo de SLA: medición en horario de servicio configurable, medición continua 24/7, o registro sin medición de cumplimiento. El plazo de respuesta se configura por prioridad y contrato.
- La moneda de presupuestos se configura por empresa. El flujo inicial es borrador, enviado, aceptado o rechazado.
- La zona horaria y el calendario concreto del horario de servicio, los plazos por prioridad y las reglas de renovación se definirán antes de medir o automatizar compromisos reales.
- Cada presupuesto admite modo de líneas (concepto, cantidad y precio unitario, con subtotal exacto) o un importe total manual. Impuestos y descuentos quedan pendientes.
- El propietario permite editar contenido y precio del presupuesto incluso después de enviarlo, aceptarlo o rechazarlo. Cada edición queda auditada; no se bloquea por estado en esta fase.

## Reglas inmobiliarias confirmadas posteriormente

- Las visitas se agendan con fecha. Las ofertas se registran y pueden aceptarse o rechazarse. Las operaciones usan estados abierta, cerrada y cancelada.
- La moneda es configurable por inmobiliaria. Los presupuestos se expresan en unidades menores exactas de esa moneda. No se ha aprobado cálculo automático de precio, comisiones o impuestos.

## Reglas hoteleras confirmadas posteriormente

- El flujo progresa de solicitud a reserva por tipo de habitación y, después, habitación asignada. Al asignar se comprueban solapamientos.
- Los estados son solicitud, pendiente, confirmada y cancelada. Una confirmada con habitación asignada bloquea esa habitación. Cada hotel elige si una pendiente asignada también la bloquea. Solicitud y cancelada no bloquean. Esta política no tiene valor por defecto implícito.
- Una solicitud puede existir sin fechas de entrada/salida. Las fechas son obligatorias antes de pasar a reserva pendiente o confirmada, con salida posterior a entrada. Quedan pendientes precios, impuestos y automatizaciones.
- El presupuesto hotelero admite importe total manual o tarifa por noche multiplicada por noches, con subtotal exacto y moneda configurable por hotel. Extras, impuestos y automatizaciones siguen pendientes.

## Detalles que requieren concreción posterior

Las etapas comerciales, los valores concretos de SLA, el cálculo de precios hoteleros e inmobiliarios, las comisiones y la política de avisos deben definirse con el propietario. Las funciones aprobadas marcan el alcance, sin asumir esas reglas de negocio.

El resto de las funciones permanece en el plan hasta completar su definición, implementación y pruebas.

## Evidencia de aceptación

Usuario de A intenta leer o modificar IDs de B y recibe NOT_FOUND. Un usuario sin permisos es rechazado antes de DB. Un contacto no puede apuntar a una empresa cliente de otro tenant. El fallo de auditoría revierte la mutación. Las pantallas permiten búsqueda, paginación, alta y edición mediante el API real del proyecto. Se prueban roles de lectura y gestión por separado. Las migraciones se validan en una base de desarrollo antes de aplicar al proyecto remoto compartido.

### Reserva web del hotel (primera versión aprobada)

Recepción conserva la reserva asistida. Un hotel que activa su página publica tarifas nocturnas por tipo de habitación en la moneda configurada. El huésped busca por fechas, ve los tipos disponibles y el precio total, elige uno y facilita nombre, apellidos y correo sin crearse una cuenta. Se confirma en pantalla y no se cobra en línea. El sistema asigna una habitación disponible, registra la tarifa confirmada y mantiene inventario y bloqueo compartidos con recepción. Si cambia el precio o se agota un tipo, el huésped vuelve a consultar y puede elegir uno de los tipos alternativos. La página no publica números de habitación, huéspedes ni reservas existentes.
