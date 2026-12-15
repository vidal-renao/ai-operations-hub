# Plan de recuperación del CRM sectorial (hotel, IT/MSP, inmobiliaria) sobre `main`

**Estado: Proposed** (2026-12-15). Requiere la aprobación del propietario antes de implementar (Fase 4). Alcance funcional ya aprobado en `0010-sector-crm.md` y `0011-crm-delivery.md` de la rama `claude/practical-darwin-srlktt`. Etiquetas: Verified · Proposed · Pending · Unknown.

## 1. Situación (Verified, 2026-12-15)
- `main` @ `833b1dd` tiene el CRM común y los sectores como «próximamente». La base compartida (`hub`) no tiene tablas `hotel_*`, `msp_*` ni de inmobiliaria.
- La línea sectorial está en `claude/practical-darwin-srlktt` (= `feat/crm-integration` + `106e254`): 241 ficheros añadidos y 110 modificados respecto a la base común `0195ec4`.
- Fusionar la rama en `main` da **32 conflictos**, incluidos `auth.ts`, `trpc.ts`, `context.ts`, `queries/auth.ts`. No se fusiona.
- Importar solo los ficheros nuevos (162 tras excluir Supabase Auth, baseline, cutover y endurecimiento de BD) da **310 errores de tipos**: la línea sectorial **reestructura el CRM común** (`crm_contact.name`, `crm_task`, router `crm` anidado, exports de `@hub/db`) y usa `zod` 4.6.7 frente al `zod` 3.25 de `main`.
- La migración `hub_023_crm_compat_existing` de la rama modifica datos y tablas de producción: añade columnas a `crm_contact`/`crm_account`/`crm_deal`, hace `UPDATE` de `crm_contact.name` y añade restricciones a `hub.role` y `hub.membership`. Además su numeración choca con `hub_023_invitation` y `hub_024_org_setting` de `main` (ya aplicadas).

## 2. Qué NO se trae (Proposed)
Supabase Auth (spec 0010-sector-crm lo propone; `main` usa Auth.js + Entra, ADR-006), capa de BD endurecida (TLS estricto, `DATABASE_SERVICE_URL`, rol `hub_crm_runtime`; causa probable del corte del cron), conversión del tenant demo legal → inmobiliaria (`022`), ensayo de cutover y subidas de `drizzle-orm`/`zod`.

## 3. Tareas (≤ 10; cada una un PR con pruebas; migraciones nuevas desde `hub_025`)
1. **Base común del CRM** (compatible con `main`): `crm_task`, oportunidades, actividad, vínculos a documentos; nombre de contacto sin romper `first_name`/`last_name`. Migración aditiva `hub_025`; sin tocar `hub.role`/`hub.membership`.
2. **Hotel**: huéspedes, habitaciones, reservas, ajustes, disponibilidad por fechas, dashboard (T-0908) y reservas web (T-0909). Migraciones `hub_026`+.
3. **IT/MSP**: contratos con SLA, presupuestos, mantenimiento, servicio.
4. **Inmobiliaria**: inmuebles, interesados, visitas, ofertas, operaciones.
5. Registro de módulos, permisos (`config/rbac.json`), navegación y menú por sector; i18n ES/EN.
6. Pruebas: cross-tenant, `rls-check`, E2E de cada sector; verificación en preview.
7. Aplicar migraciones a la base compartida (aprobación expresa, con copia previa y plan de vuelta atrás) y despliegue a producción (aprobación expresa).
Orden: 1 → 2 (hotel primero, por petición del propietario) → 5/6 → 3 → 4.

## 4. Riesgos
- Cualquier migración sobre `crm_contact` afecta a datos reales de la base compartida (otras apps comparten el proyecto; solo se toca `hub`).
- Mezclar `zod` 3 y 4 rompe los tipos: el código sectorial hay que adaptarlo a `zod` 3 o hacer la migración a 4 como tarea propia.
- Sin base de pruebas con PostgreSQL local, `rls-check` no se puede ejecutar aquí (`DATABASE_URL` ausente).
