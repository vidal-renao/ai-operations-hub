# IT/MSP: contratos y presupuestos iniciales

Decisiones del propietario, 2026-11-29: cada contrato elige SLA por horario de servicio, 24/7 o solo registro; cada empresa configura la moneda de sus presupuestos. El presupuesto admite líneas calculadas o importe total manual. Su flujo es borrador → enviado → aceptado o rechazado.

## Importes exactos

- La empresa debe configurar una moneda antes de crear un presupuesto. Se aceptan los códigos de moneda con unidades menores conocidas por `Intl.supportedValuesOf('currency')` en el Node 22 fijado por el proyecto. Los códigos sin escala conocida se rechazan.
- El presupuesto copia la moneda vigente al crearse. Cambiar la moneda de la empresa afecta solo a presupuestos nuevos.
- Se guardan y transmiten importes enteros en **unidades menores** de esa moneda como strings decimales, con máximo 20 dígitos. EUR: 1234 representa 12,34 EUR. JPY: 1234 representa 1234 JPY. KWD: 1234 representa 1,234 KWD.
- Una línea guarda concepto, cantidad decimal positiva con hasta cuatro decimales y precio unitario en unidades menores. El subtotal se calcula con `BigInt`. Si requiere redondeo o excede 20 dígitos, se rechaza hasta acordar una política. El total suma los subtotales sin coma flotante.
- En modo manual se guarda un importe total entero en unidades menores. No puede coexistir con líneas.
- El formulario envía la moneda que mostró al usuario. La creación bloquea la configuración de moneda en la transacción y rechaza el presupuesto si la empresa la cambió mientras se editaba.
- El propietario permite editar contenido e importes incluso después de enviar, aceptar o rechazar. Cada cambio conserva su auditoría transaccional.
- No se aplican impuestos, descuentos, comisiones ni envío externo. Esas reglas requieren definición del propietario.

## SLA y renovación

Cada contrato apunta a una empresa cliente del mismo tenant, almacena el modo de SLA y, de forma opcional, cuatro plazos de respuesta positivos en minutos según la prioridad de ticket existente. Las fechas de inicio y renovación se guardan si se proporcionan. Seleccionar un modo no inicia una medición: el calendario, la zona horaria, la vinculación ticket-contrato y el cálculo de cumplimiento están pendientes de definición. El modo de solo registro no implica medición.

La migración `017_it_msp_crm.sql` habilita y fuerza RLS en las cuatro tablas nuevas, con FK compuestas para empresa cliente y líneas. No incluye GRANT para un rol remoto no inspeccionado. Requiere la revisión del baseline antes de aplicar deltas al proyecto Supabase compartido.

## Activos y mantenimiento

La migración `020_msp_service.sql` asocia cada activo de ITSM de forma opcional a una empresa cliente CRM del mismo tenant, permite vincular tickets a contratos del mismo tenant y crea `hub.msp_maintenance` para registrar título, activo, fecha prevista y notas. Ninguna fecha dispara ejecución ni aviso automático. La asociación entre ticket, activo y contrato se comprueba también mediante triggers al cambiar posteriormente el cliente del activo o del contrato. El valor de cliente de un activo sin asignar no se infiere.

Las rutas de activos y mantenimientos requieren `crm.record.view` o `crm.record.manage` según lectura o mutación y, además, `itsm.asset.manage`. Vincular un ticket a contrato exige `crm.record.manage` e `itsm.ticket.edit`. Todas las mutaciones y su auditoría comparten la misma transacción.
