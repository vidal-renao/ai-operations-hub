# ADR-007 — Supabase Auth y primera versión de CRM por sector

**Status:** Accepted por decisión explícita del propietario el 2026-11-29.
**Supersedes:** ADR-006 y el alcance Entra de 0009. La migración de autenticación conserva una revisión antes de cortar producción.

## Decisiones confirmadas

- Se utiliza Supabase Auth para identificar usuarios.
- Cada usuario trabaja con una sola empresa en la primera versión. El acceso de un usuario a varias empresas queda para una fase posterior.
- Los sectores iniciales son hoteles y alojamientos, inmobiliarias y servicios informáticos/MSP.
- La plataforma es multiempresa y adapta su CRM al sector de cada empresa.
- Las decisiones funcionales pendientes se consultan al propietario antes de implementarse.
- Cada empresa se registra y elige su sector, utilizando el proyecto Supabase compartido existente.

## Integración con el proyecto existente

El contrato actualizado de producto está en `../0010-sector-crm.md`. El modelo `hub.user`, `hub.membership` y `hub.role` sigue siendo el punto de partida para la autorización de empresa. La identidad de Supabase debe verificarse en el servidor y vincularse por identificador estable. La empresa solicitada por el cliente debe contrastarse con la pertenencia del usuario.

La propuesta técnica de la revisión es conservar el acceso de datos mediante `withTenant` y un rol de aplicación sometido a RLS. Una sesión Supabase no transmite automáticamente su identidad a la conexión postgres.js existente. La correspondencia exacta de identidad y las restricciones SQL requieren migración revisada y pruebas.

Las tablas account/session existentes y los datos actuales se inspeccionarán antes de proponer migraciones. El cambio de proveedor documentado aquí no autoriza borrar datos ni cambiar la configuración del proyecto remoto.

## Decisiones pendientes

- Configuración segura de las conexiones runtime/servicio y prueba del proyecto compartido.
- Campos, etapas, permisos y automatizaciones concretas de cada CRM.

Las variables Entra y el registro de aplicación Microsoft dejan de ser requisitos de esta fase. Las decisiones pendientes conservan ese estado hasta recibir una respuesta inequívoca del propietario.

## Implementación local y pruebas

La sesión se verifica mediante Supabase getUser. El servidor resuelve una pertenencia única, activa y con rol de la misma empresa. El nuevo registro crea perfil, empresa, Owner, membresía y auditoría en una transacción serializada por identidad. El rol Owner se limita a la empresa recién creada. Nunca se enlazan perfiles por una coincidencia de correo.

El middleware admite la sesión verificada y las entradas de datos vuelven a comprobar pertenencia y permisos. La clave del gate legado conserva únicamente diagnóstico de entornos sin Supabase configurado y no produce una identidad de propietario.

DATABASE_SERVICE_URL separa identidad, alta y runner de DATABASE_URL runtime. withTenant rechaza roles superusuario o BYPASSRLS. El delta 013 y los esquemas Drizzle definen unicidad de identidad, una empresa por usuario y coherencia empresa/rol. Los conflictos de datos bloquean la migración sin borrar ni combinar filas.
