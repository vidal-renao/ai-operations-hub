# Primera fase de mejoras mediante harness

Orden por riesgo. Los estados reflejan trabajo local del 2026-11-29. Ninguna tarea se declara cerrada en `specs/0005-tasks.md` mientras falte la verificación completa y el commit requerido por el proyecto.

| Tarea | Requisito | Estado y validación |
|---|---|---|
| H-01 Auditar implementación, dependencias y adecuación del harness | FR-IMP-02 | Informe local elaborado con fuentes y límites de la revisión. |
| H-02 Impedir redirección externa en el acceso | EARS-SEC-001 | Implementado localmente. Tres regresiones fallaban antes. Nueve pruebas de ruta pasan. |
| H-03 Incorporar parches Next.js compatibles con la rama 15 | EARS-OPS-002 | 15.5.27 → 15.5.29. Instalación, pruebas y build verificados. Las fuentes locales resolvieron la dependencia de red. |
| H-04 Incorporar EARS, tareas y memoria a las instrucciones existentes | FR-IMP-02 | Implementado localmente. Gate 0 y Gate 1 pendientes. |
| H-05 Implementar Supabase Auth y pertenencia única según 0010 y ADR-007 | EARS-SEC-002, FR-CRMSEC-02/03 | Base implementada localmente con autorregistro y pertenencia única. Pruebas unitarias, SSR/API y PostgreSQL efímero correctas. Pendiente conexión y prueba completa con Supabase. |
| H-06 Recuperar migraciones y comprobar aislamiento con rol de aplicación | EARS-SEC-003, T-0104 | Deltas 013–021 probados por grupos en fixtures PostgreSQL locales con rol runtime real; 022 probada sobre fixture mínimo PostgreSQL 16, pendiente contra el baseline real. `db:baseline` inspecciona solo lectura. Faltan el baseline original, grants reales y prueba de la base completa de desarrollo. |
| H-07 Remediar dependencias restantes según exposición y compatibilidad | NFR-SEC-01/02 | Vitest 4.1.12 y Vite 6.4.5 instalados. Auditoría sin críticos y sin avisos de esos paquetes; Tinypool retirado. Quedan dependencias altas/moderadas, incluido XLSX. |
| H-08 Validar fronteras HTTP, logs y gates con casos reales | CLAUDE.md, FR-HARD-04 | Copilot, SSR/API, tamaño real de documentos y serialización segura de errores, incluidos históricos, implementados y probados localmente. Pendientes casos reales y servicios configurados. |
| H-09 Organizar agentes y entornos de desarrollo | FR-IMP-02 | Plan en `../plan/orchestration.md`. Agentes de identidad, datos, aplicación y revisión integrados, con resultados en MEMORY.md. Pendientes configuración de servicios y gates. |
| H-10 Base común CRM de contactos, empresas, oportunidades y tareas | FR-CRMCORE-01/03, NFR-CRMCORE-01/05 | API, formularios, permisos, actividad y documentos vinculados implementados localmente en deltas 014–016 y 021. Pruebas PostgreSQL de RLS/FK, paginación y rollback correctas. Pendiente Supabase real. |
| H-11 CRM IT/MSP | specs/0011-crm-delivery.md | Contratos, SLA configurado, presupuestos exactos, activos por cliente, mantenimiento programado y vínculo ticket/contrato con API/UI, deltas 017/020 y pruebas PostgreSQL locales. Medición SLA espera calendario aprobado. |
| H-12 CRM inmobiliaria | specs/0011-crm-delivery.md | Inmuebles, interesados y coincidencias, visitas, ofertas, operaciones y moneda exacta con API/UI, delta 018 y prueba PostgreSQL local. Sin comisiones ni automatismos. |
| H-13 CRM hotel | specs/0011-crm-delivery.md | Huéspedes, habitaciones, solicitudes, reservas y cotizaciones manuales/por noche con API/UI, delta 019 y prueba PostgreSQL local de solapamiento concurrente. Sin tarifas inferidas ni automatismos. |
| H-14 Ensayo de corte CRM | H-05, H-06 y H-10–H-13 | Supabase Auth, aislamiento, CRM y Storage comprobados localmente en navegador. DDL de referencia, ledger y restauración comprobados. Preview y gates externos pendientes. |
| H-15 Compatibilidad aditiva de CRM compartido | OQ-004, H-10 y H-14 | Rama `feat/crm-integration`: puente aditivo 023–030 sobre la copia de 25 tablas; cinco pruebas de routers reales, incluidos escritura del contrato desplegado y lectura sectorial, y RLS con rol runtime local. Pendientes backup remoto restaurado, conexiones verificadas y Preview autenticada antes de tocar Supabase compartido. |

Los tres flujos sectoriales pasaron con Supabase local y datos sintéticos según specs/0011-crm-delivery.md. La comprobación en Preview remoto, los casos reales y los gates de producción siguen pendientes.
