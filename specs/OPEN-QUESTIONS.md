# Open Questions

> Agents append here instead of guessing. Format: question, context, options, recommended option. The CTO resolves by editing the relevant spec and removing the entry.

---

## OQ-001 — rls-check: convertir skip a hard-fail en Fase C — RESOLVED ✓

- **Resolved:** Phase C (T-0104). The skip block has been removed from `packages/db/src/rls/check.ts`.
- Missing `DATABASE_URL` is now a hard `process.exit(1)`.
- Cross-tenant red-team test added: authenticated role + SET LOCAL app.tenant_id = tenantB
  tries to read tenantA rows → must return 0. Fails CI if it doesn't.

---

## OQ-002 — Añadir DATABASE_URL como secret en GitHub Actions — RESOLVED ✓

- **Resolved:** Phase C. CI workflow updated — `DATABASE_URL` wired as env secret.
- URL type: **pooled (Supavisor, port 6543)** per CTO instruction (overrides original recommendation of direct URL).
- `pnpm db:seed` runs before `pnpm verify` in CI so rls-check has tenant data for the red-team test.
- To use: add `DATABASE_URL` secret in GitHub repo settings → Actions secrets, value =
  `postgresql://postgres.focgfmhgfmhmcbywwsej:[PASSWORD]@aws-0-eu-west-1.pooler.supabase.com:6543/postgres`

---

### Template
```
## OQ-NNN — <short title>
- Context: <where this came up, which task/spec>
- Question: <the decision needed>
- Options: A) … B) … C) …
- Recommendation: <your pick + one-line why>
- Status: OPEN
```

---

## OQ-003 — CRM: etapas del pipeline fijas o configurables
- Context: `specs/0010-crm.md` (DRAFT), FR-CRM-07. El MVP propone un enum cerrado (`lead`, `qualified`, `proposal`, `negotiation`, `won`, `lost`). La regla "configuración sobre personalización" sugiere que las industrias podrían necesitar etapas distintas.
- Question: ¿Las etapas son un enum global fijo o se configuran por tenant/plantilla de industria?
- Options: A) Enum global fijo en código + `CHECK` en DB. B) Etapas definidas en `config/industry.templates.json` y validadas por Zod/config (sin tabla). C) Tabla `crm_pipeline_stage` por tenant, editable.
- Recommendation: A para el MVP (menor riesgo, sin ramas por industria); migrar a B cuando exista un caso real, evitando abstracción prematura.
- Status: RESOLVED — Aprobado por el propietario 2026-12-05: opción A (enum global fijo + CHECK en DB) para el MVP.
---

## OQ-004 — CRM: modelo de importe y moneda de los deals
- Context: `specs/0010-crm.md` (DRAFT), FR-CRM-08 y FR-CRM-04 AC2. Mercado objetivo con CHF/EUR/USD; los totales por cuenta no pueden sumar monedas distintas sin conversión.
- Question: ¿Cómo se almacena y se agrega el importe?
- Options: A) `amount numeric(14,2)` + `currency` ISO 4217 por deal; totales agrupados por moneda, sin conversión. B) Una moneda por tenant (`organization`), sin campo por deal. C) Importe en céntimos (`bigint`) + moneda, con conversión futura.
- Recommendation: A (flexible y sin conversión que exigiría tipos de cambio); revisar C si aparecen problemas de redondeo.
- Status: RESOLVED — Aprobado por el propietario 2026-12-05: opción A (importe y moneda simples, sin conversión).
---

## OQ-005 — CRM: borrado, retención y supresión de datos personales
- Context: `specs/0010-crm.md` (DRAFT), secciones 1.2 y 2. Los contactos contienen PII (nombre, email, teléfono). El MVP no incluye borrado; no hay política de retención ni de derecho de supresión (nDSG/GDPR), y el `audit_log` es inmutable (no admite UPDATE/DELETE).
- Question: ¿Cómo se gestiona el borrado y la supresión sin romper la inmutabilidad de la auditoría?
- Options: A) Sin borrado en el MVP; supresión manual por operaciones. B) Soft delete (`deleted_at`) con filtro en repositorios y purga posterior. C) Borrado duro + anonimización de contactos (campos PII nulos) y `audit_log` sin PII en claro (marcador `[redacted]`).
- Recommendation: C para contactos, con retención documentada en un ADR; mantener A solo mientras no haya clientes reales. Requiere decidir el plazo de retención.
- Status: RESOLVED (parcial) — Aprobado 2026-12-05: opción C para contactos, con ADR de retención. Pending: plazo de retención (decisión del CTO).
---

## OQ-006 — CRM: granularidad de permisos y propiedad de registros
- Context: `specs/0010-crm.md` (DRAFT), FR-CRM-11 y sección 6. `config/rbac.json` solo define `crm.record.view` y `crm.record.manage`. El rol `Agent` tiene solo `view`; `Admin` tiene `crm.*`. El campo `owner_id` de deal existe pero no condiciona el acceso.
- Question: ¿Basta con view/manage por módulo, o se necesitan permisos separados (create/edit/delete) y acceso por propietario?
- Options: A) Mantener view/manage; `owner_id` solo informativo. B) Dividir en `crm.record.create/edit/delete` (cambio en `rbac.json` + roles). C) Añadir permisos por registro (solo el propietario o roles superiores edita).
- Recommendation: A para el MVP; documentar B/C como evolución. Confirmar además qué rol por defecto (aparte de Admin) recibe `crm.record.manage`.
- Status: RESOLVED — Aprobado por el propietario 2026-12-05: opción A para el MVP. Pending: confirmar rol por defecto con `crm.record.manage`.
---

## OQ-007 — CRM: vínculo entre tickets ITSM y contactos CRM
- Context: `specs/0003-data-model.md` indica `itsm_ticket *─1 crm_contact (client)` y `client_id` en `itsm_ticket`, pero el esquema ITSM implementado no tiene `client_id`. `specs/0010-crm.md` lo deja fuera de alcance.
- Question: ¿Se implementa el vínculo en este hito, en otro posterior, o se corrige el spec de datos?
- Options: A) Fuera del MVP CRM; corregir 0003 para marcar `client_id` como futuro. B) Añadir `client_id` nullable (fk `crm_contact`) a `itsm_ticket` en una tarea separada tras el CRM. C) Incluirlo en este spec.
- Recommendation: B tras completar el CRM, evitando acoplar ITSM con un módulo opcional (los tenants sin CRM no tendrían el dato).
- Status: RESOLVED — Aprobado por el propietario 2026-12-05: opción B, tras completar el CRM.
---

## OQ-008 — CRM: unicidad y deduplicación de contactos por email
- Context: `specs/0010-crm.md` (DRAFT), sección 5. El MVP permite emails duplicados dentro del tenant; la deduplicación/fusión está fuera de alcance.
- Question: ¿Se impone unicidad de email por tenant?
- Options: A) Sin restricción (duplicados permitidos). B) Índice único parcial `(tenant_id, lower(email))` donde email no sea nulo. C) Aviso no bloqueante en la UI al detectar un posible duplicado.
- Recommendation: C para el MVP (no bloquea casos legítimos como un correo compartido) y valorar B cuando exista importación.
- Status: RESOLVED — Aprobado por el propietario 2026-12-05: opción C para el MVP.
---

## OQ-009 — CRM: herramienta de pruebas E2E
- Context: `specs/0010-crm.md` (DRAFT), sección 7. El spec exige Playwright E2E, pero no hay Playwright instalado en el repo y `pnpm verify` no ejecuta E2E (typecheck + eslint + vitest + `rls-check`).
- Question: ¿Se introduce Playwright como dependencia y job de CI, y se incluye en `pnpm verify`?
- Options: A) Añadir Playwright (devDependency en `apps/web`) con un job de CI separado y semilla de dos tenants. B) Mantener solo vitest + pruebas de integración y marcar el E2E como manual. C) Otra herramienta ya aprobada por el CTO.
- Recommendation: A en un job de CI independiente, sin bloquear `pnpm verify` local; requiere tarea propia y entorno con `DATABASE_URL`.
- Status: RESOLVED — Opción A aplicada: job de CI separado (`.github/workflows/e2e.yml`, solo `workflow_dispatch` y push a main, no es check requerido de `ci.yml`), Playwright `@playwright/test@1.65.2` fijado como devDependency en `apps/web`; fuera de `pnpm verify` local.
---

## OQ-010 — Alinear 0003-data-model con el esquema real de `audit_log`
- Context: `specs/0010-crm.md` (DRAFT) sigue el esquema implementado de `audit_log` (`packages/db/src/schema/itsm.ts`: `actor_id`, `payload`). `specs/0003-data-model.md` describe otras columnas (`actor_user_id`, `diff`, `ip`, `trace_id`), por lo que divergen.
- Question: ¿Se alinea 0003 con el código o se migra el código a 0003?
- Options: A) Corregir 0003 para reflejar el esquema implementado (`actor_id`, `payload`). B) Migrar `audit_log` a las columnas de 0003. C) Mantener ambos y documentar la divergencia como deuda.
- Recommendation: A (spec-wins no aplica aquí porque el código está en uso y auditado); registrar `ip`/`trace_id` como evolución futura si se necesitan.
- Status: RESOLVED — Aprobado por el propietario 2026-12-05: opción A, `specs/0003` se alinea con el esquema implementado.
---

## OQ-011 — Control de acceso por módulo activo (transversal)
- Context: `specs/0010-crm.md` (DRAFT), sección 5. Ningún spec define qué ocurre cuando un tenant sin el módulo activo accede a sus rutas o procedimientos (p. ej. `crm` desactivado). Afecta a todos los módulos, no solo a CRM.
- Question: ¿Las rutas y procedimientos de un módulo no activo para el tenant deben rechazarse (404/`FORBIDDEN`) o basta con ocultar la navegación?
- Options: A) Solo ocultar nav (comportamiento actual). B) Rechazar en backend y rutas con 404 uniforme. C) Rechazar en backend con `FORBIDDEN` y 404 en rutas.
- Recommendation: B, aplicado de forma transversal mediante un guard común de módulos, en un spec propio; fuera de 0010.
- Status: RESOLVED — Aprobado por el propietario 2026-12-05: opción B, en spec propio. Pending: redactar ese spec.

---

## OQ-012 — `input.tenantSlug` no está ligado al tenant del contexto en los procedimientos tRPC (transversal)
- Context: auditoría de la tarea 2 de CRM (`specs/0010-crm.md` §8). Los procedimientos de ITSM y CRM resuelven el tenant a partir de `input.tenantSlug` sin compararlo con `ctx.tenantSlug`. Mientras no exista RBAC por tenant (T-0105) es latente; una vez aterrice, un usuario autenticado en un tenant podría operar sobre otro cambiando el slug de la entrada (P0 de aislamiento multi-tenant).
- Question: ¿Cómo se garantiza que el tenant de la petición es el del contexto autenticado?
- Options: A) Middleware que rechaza `input.tenantSlug !== ctx.tenantSlug`. B) Derivar el tenant solo de `ctx` y eliminar `tenantSlug` de los inputs.
- Recommendation: B.
- Status: OPEN
- Nota (auditoría de pantallas CRM): la opción A rompería las mutaciones CRM desde el navegador, porque `ctx.tenantSlug` llega vacío en el cliente (el contexto solo se rellena en el caller en proceso del servidor); el middleware rechazaría toda mutación legítima. Se prefiere B, atada a T-0105 (cuando exista sesión real, el tenant se deriva de `ctx`).
- Verificación (2026-12-07, código en `main` de la rama de trabajo): **B no aporta aislamiento hoy**. `createContext` toma `tenantSlug` de la cabecera `x-tenant-slug`, que controla el cliente, y `getSession()` (`apps/web/src/lib/auth.ts`) devuelve `permissions: ['*']` y `actorId: 'demo-user'` para cualquier petición. Derivar el tenant de `ctx` sería igual de manipulable que `input.tenantSlug`. Ningún procedimiento ITSM, CRM, documentos, agente ni workflow compara input y contexto.
- Consecuencia: el riesgo P0 es real en cuanto la puerta de acceso compartida no sea la única barrera. Solo se cierra con sesión real que ate usuario y tenant (T-0105). Hasta entonces, cualquier cambio en código sería cosmético.
- Propuesta de decisión para el CTO: (1) aceptar que el aislamiento depende de T-0105 y mantener el riesgo documentado, o (2) adelantar un mínimo viable: resolver el tenant en el servidor desde una membresía verificada, en lugar de la cabecera. Sin decisión, no se modifica autorización. Estado: **OPEN** (bloqueada por T-0105). **Actualización 2026-12-11:** con `AUTH_MODE=entra` el tenant se resuelve desde la membresía de la sesión y un `tenantSlug` ajeno recibe `FORBIDDEN` antes de cualquier consulta (`permissionProcedure`, test `auth-cross-tenant.integration.test.ts`). Producción sigue en `AUTH_MODE=demo` (por defecto), así que la exposición sigue abierta hasta la Fase D (T-1054).
- Referencia: `specs/0009-real-auth.md` (APPROVED, CTO, 2026-07-16) ya define la opción 2: el tenant se resuelve en servidor desde `hub.membership`, nunca desde cabecera ni input, y un `tenantSlug` sin membresía se rechaza. Incluye la prueba de rechazo cross-tenant a nivel de procedimiento. Falta implementar la Fase C (T-1053), que requiere credenciales de Entra ID y revisión del CTO.

---

## OQ-013 — El `errorFormatter` de tRPC no sanea los mensajes de `INTERNAL_SERVER_ERROR` (transversal)
- Context: auditoría de la tarea 2 de CRM. Los errores inesperados (p. ej. violaciones de constraint de Postgres, códigos 23503/23514) llegan al cliente con el texto original de la base de datos, que expone nombres de tablas/constraints y potencialmente valores.
- Question: ¿Cómo se evita filtrar mensajes internos al cliente?
- Options: A) Mensaje genérico para `INTERNAL_SERVER_ERROR` más `traceId` para correlación en logs. B) Mapear 23503/23514 a `BAD_REQUEST` en los repositorios/routers.
- Recommendation: A, más B para CRM.
- Status: OPEN

---

## OQ-014 — CI ejecuta db:seed contra la base compartida en cada pull_request
- Context: `ci.yml` ejecuta `db:seed` en `pull_request` y en `push` contra el proyecto Supabase compartido; el seed escribe datos demo antes de la revisión o el merge.
- Question: ¿Debe CI sembrar la base compartida en pull requests, o solo en push a la rama por defecto / en un entorno dedicado?
- Options: A) Sembrar solo en push a main. B) Mantener en todas las ejecuciones con una base de datos demo dedicada. C) Mantener como está y aceptar el riesgo.
- Recommendation: A.
- Status: RESOLVED — ver OQ-016 (CI ya no usa la base compartida).

---

## OQ-015 — Índices únicos de clave natural en CRM
- Context: `hub_020` no define restricciones únicas sobre `(tenant_id, name)` en cuentas ni `(tenant_id, email)` en contactos; los duplicados son posibles desde la UI de CRM y el seed solo puede mitigarlos a nivel de aplicación.
- Question: ¿Se añaden índices únicos y cómo se tratan los duplicados existentes?
- Options: A) Añadir índices únicos en una migración nueva tras limpiar duplicados. B) Mantener solo comprobaciones a nivel de aplicación.
- Recommendation: A, tras una auditoría de duplicados de solo lectura.
- Status: OPEN

---

## OQ-016 — Tests de integración y seed contra la base compartida (ampliación de OQ-014)
- Context: auditoría de 512124e..30fa0bf. `ci.yml` ejecuta `pnpm verify` (incluye los tests `*.integration.test.ts`, que crean y borran organizaciones temporales con slug aleatorio) y `db:seed` con el secreto `DATABASE_URL` del proyecto compartido. El seed no tiene ninguna guarda de entorno. Además, `db:seed` hace `ON CONFLICT (slug) DO UPDATE SET active_modules`, que restablece las activaciones del Marketplace en cada push, y reescribe los permisos de los roles Owner/Admin.
- Question: ¿Se ejecutan tests de integración y seed contra una base efímera en CI y se añade una guarda (`ALLOW_SEED=1` o lista de proyectos permitidos) al seed?
- Options: A) Postgres efímero como servicio en CI (coste cero) para tests de integración; seed solo manual o con guarda. B) Mantener la base compartida con guarda de seed. C) Dejar como está.
- Recommendation: A. Los tests de aislamiento ya exigen un rol BYPASSRLS y fallan con un mensaje claro si no lo es.
- Status: RESOLVED (A, aprobado por el propietario 2026-12-07): `ci.yml` y `e2e.yml` usan un servicio `pgvector/pgvector:pg17` efímero, `scripts/ci-db-init.sh` (rechaza hosts no locales) aplica el baseline, y `sslmode=disable` es el único opt-out de TLS. Ningún workflow usa ya `secrets.DATABASE_URL`. Verificado en local; **Unknown** la ejecución en GitHub Actions (minutos gratuitos bloqueados).

---

## OQ-017 — El tenant lo elige el cliente y la sesión demo concede `['*']`
- Context: `getSession()` devuelve `permissions: ['*']` y el tenant se resuelve desde `tenantSlug`/ruta. Los filtros por `tenant_id` impiden cruzar tenants por id dentro de un contexto, pero cualquiera que supere la puerta de acceso puede elegir el tenant cambiando el slug. Ya recogido en OQ-012.
- Question: Sin cambio nuevo: se resuelve con T-1053 (sesión real y membresía). Se registra aquí para que ningún despliegue de estos commits se presente como "multi-tenant seguro".
- Status: OPEN (bloqueado por T-1053)

---

## OQ-018 — Primer inicio de sesión: vínculo de una identidad Entra con `hub.user` (T-1053 tarea 4)
- Context: la spec 0009 y el ADR-006 definen `hub.user.provider`/`provider_account_id` pero no qué ocurre cuando alguien se autentica con Entra y no existe fila enlazada. El adaptador `@auth/drizzle-adapter` hace `createUser` por defecto (alta automática sin membresía), y `hub.user.email` es único: un usuario sembrado con el mismo email chocaría. Un enlace automático por email es un riesgo conocido de toma de cuenta si el IdP no verifica el email (con Entra multi-tenant el claim `email` no es una prueba de propiedad).
- Question: ¿Cómo se vincula la identidad (`tid` + `oid`) con un `hub.user`?
- Options: A) Solo usuarios preexistentes: el login se rechaza si no hay `hub.user` con membresía; el primer login enlaza `provider`/`provider_account_id` solo si el email coincide Y existe una invitación/membresía previa (M7, sin alta automática). B) Alta automática de `hub.user` sin membresía (deny-all) y un administrador asigna el rol después. C) Enlace automático por email sin más comprobación.
- Recommendation: A para el MVP (cierra el riesgo de toma de cuenta y de alta de desconocidos; coherente con "deny by default"). C queda descartada.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (solo usuarios preexistentes con membresía; sin alta automática; enlace `provider`/`provider_account_id` en el primer login solo si el email coincide y ya existe membresía).

---

## OQ-019 — `getSession()` asíncrono y convivencia con el modo demo hasta la Fase D (T-1053 tarea 5)
- Context: la spec 0009 dice "no calling code changes", pero `getSession()` hoy es síncrono (`apps/web/src/lib/auth.ts`) y resolver la sesión real exige leer la cookie y consultar `hub.session`/`hub.membership` (E/S). Todos los llamadores (`server/context.ts`, layouts, páginas de admin, `lib/crm/server.ts`) tendrían que pasar a `await`. Además, activar el flujo real en producción es la Fase D (T-1054), que requiere confirmación explícita del CTO; la spec no define un interruptor.
- Question: ¿Se acepta que `getSession()` pase a `Promise<Session>` (cambio de todos los llamadores, tipado y verificable) y se introduce un interruptor `AUTH_MODE=demo|entra` con valor por defecto `demo` para que desplegar el código no cambie el comportamiento de producción antes de la Fase D?
- Options: A) Sí a ambos: `AUTH_MODE` por defecto `demo` (comportamiento actual, `['*']` tras la puerta); `entra` activa la resolución real, deny-by-default. B) Cambiar directamente a real sin interruptor (corte en el despliegue). C) Mantener síncrono con una caché de sesión poblada por el middleware (más complejo, menos verificable).
- Recommendation: A. Evita el corte sorpresa (riesgo R4 del plan) y permite probar el modo real en local/preview.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (`getSession()` async; `AUTH_MODE=demo|entra`, por defecto `demo`). La Fase D (T-1054) sigue requiriendo confirmación explícita del CTO.

---

## OQ-020 — Riesgo residual del primer enlace por email (consecuencia de OQ-018 A)
- Context: implementada la opción A de OQ-018 (`apps/web/src/lib/auth-signin.ts`): un usuario preexistente con membresía activa enlaza su identidad Entra en el primer login si el `email` del token coincide. Con el endpoint multi-tenant `common`, el claim `email` lo controla el administrador del directorio Entra de origen: no prueba que la persona sea la dueña de esa dirección. Un atacante con su propio directorio Entra podría emitir un token con el email de un usuario del hub y quedarse con su cuenta si este aún no ha hecho su primer login (confianza en el primer uso, TOFU). Además, la clave de identidad es el `sub` de Auth.js (por aplicación); el `tid` se valida pero no se guarda.
- Question: ¿Qué control adicional se exige antes de activar `AUTH_MODE=entra` en producción (Fase D)?
- Options: A) Lista de permitidos de tenants Entra (`tid`) por organización o por entorno (p. ej. `AUTH_ALLOWED_ENTRA_TENANTS`), exigida para enlazar, fail-closed. B) Pre-vinculación por un administrador (invitación en M7 que guarda `tid` + `oid` esperados) y desactivar el enlace por email. C) Aceptar el riesgo documentado (solo para demos sin datos reales).
- Recommendation: A como mínimo antes de la Fase D; B cuando exista la UI de invitaciones (T-0701). C solo si `AUTH_MODE=entra` se usa con datos de demo.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (por entorno). Implementado: `AUTH_ALLOWED_ENTRA_TENANTS` (UUIDs separados por comas; obligatoria, vacía = nadie, sin `common`/comodines), comprobada en **cada** inicio de sesión (no solo al enlazar), de modo que retirar un tenant corta también las identidades ya enlazadas. **Pending:** la opción B (pre-vinculación de `tid`+`oid` por invitación) cuando exista T-0701; la clave de identidad sigue siendo el `sub` de Auth.js.

---

## OQ-021 — T-0701: modelo de invitación
- Context: hoy un usuario solo entra si ya existe `hub.user` + membresía activa (OQ-018 A); solo se puede dar de alta con el CLI `provision-users`. Crear la membresía activa antes de que la persona se autentique deja acceso permanente ante un email mal escrito.
- Question: ¿Cómo se representa una invitación?
- Options: A) Tabla `hub.invitation` (`@tenant`, RLS) con estado y caducidad; la aceptación en el primer login crea usuario y membresía en una transacción (requiere cambiar `decideSignIn`, código security-critical). B) El admin crea directamente usuario + membresía activa desde la UI (sin paso de aceptación). C) Membresía con estado `invited`.
- Recommendation: A. Da caducidad, revocación y un sitio donde guardar el `tid` esperado (OQ-023); B repite el riesgo del email mal escrito; C obliga a tocar todos los sitios que hoy filtran por `status='active'`.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (tabla `hub.invitation`, aceptación en el primer login). (bloquea T-0701; spec `0011-user-invitations.md` en DRAFT)

## OQ-022 — T-0701: entrega de la invitación
- Context: no hay proveedor de correo en el repo. Como el login es Entra y se enlaza por email, la invitación no necesita token: el invitado solo debe iniciar sesión con ese email.
- Question: ¿Cómo se avisa al invitado?
- Options: A) Sin correo: la UI muestra la URL de acceso (`/login`) para que el admin la comparta. B) Correo transaccional desde la app (p. ej. Resend): nuevo servicio, posible coste y transferencia de datos personales a un tercero (nDSG). C) A ahora, B en un spec posterior.
- Recommendation: C (A para el MVP; sin coste ni servicio nuevo).
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción C (sin correo en el MVP: la UI muestra la URL de acceso; correo transaccional en un spec posterior, con aprobación de coste y nDSG).

## OQ-023 — T-0701: pre-vinculación del tenant Entra (cierra OQ-020 B)
- Context: la lista `AUTH_ALLOWED_ENTRA_TENANTS` es por entorno. El admin conoce el directorio de la persona, no su `oid` hasta que inicia sesión.
- Question: ¿La invitación puede fijar el `tid` esperado?
- Options: A) Campo opcional `expected_entra_tid`; si existe, debe coincidir. B) Obligatorio. C) No guardar `tid`.
- Recommendation: A (obligatorio solo si el CTO lo decide para producción). `oid` no se pre-vincula: se desconoce antes del primer login; la clave de identidad sigue siendo `sub`.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (`expected_entra_tid` opcional; `oid` no se pre-vincula; clave de identidad sigue siendo `sub`). Cierra OQ-020 B.

## OQ-024 — T-0701: reglas de privilegio al invitar y gestionar
- Context: `platform.users.manage` permitiría a un Admin concederse o conceder permisos que no tiene, o degradar al único Owner.
- Question: ¿Qué límites se aplican?
- Options: A) Solo se puede asignar un rol cuyos permisos sean un subconjunto de los propios; solo un Owner invita/gestiona Owners; el último Owner activo no puede degradarse, suspenderse ni retirarse. B) Sin límites (cualquiera con `platform.users.manage`). C) Solo Owners gestionan usuarios.
- Recommendation: A.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (solo roles con permisos ⊆ propios; solo un Owner gestiona Owners; el último Owner activo no se toca).

## OQ-025 — T-0701: reparto del alcance
- Context: T-0701 dice "Users & Roles & Permissions admin UI (RBAC editor)", que mezcla invitar/gestionar miembros y editar roles y permisos.
- Question: ¿Se divide?
- Options: A) T-0701a invitaciones y gestión de miembros (spec 0011) y T-0701b editor de roles en un spec propio. B) Todo en una sola spec. 
- Recommendation: A. El editor de roles tiene su propio riesgo (modificar permisos de roles en uso) y no bloquea el alta de usuarios.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (T-0701a invitaciones y miembros, spec 0011; T-0701b editor de roles en spec propio).

---

## OQ-026 — T-0701: caducidad y límites por defecto de las invitaciones
- Context: la spec 0011 exige caducidad (FR-INV-01) y límites (NFR-INV-02) pero no fija los valores. El repositorio usa como valores de implementación, parametrizables por llamada: caducidad 14 días (`DEFAULT_INVITATION_TTL_DAYS`), máximo 100 invitaciones pendientes por tenant y máximo 10 invitaciones creadas por minuto y tenant (`DEFAULT_MAX_INVITATIONS_PER_MINUTE`, cuenta cualquier estado).
- Question: ¿Qué valores se aprueban?
- Options: A) 14 días. B) 7 días. C) Configurable por tenant (requiere T-0702).
- Recommendation: A para el plazo en el MVP (C cuando existan los ajustes de organización); 100 pendientes y 10 por minuto como límites.
- Status: OPEN (el valor provisional no bloquea; confirmar o ajustar antes del cutover)
- Nota 2026-12-12: la opción C (configurable por tenant) se aborda en T-0702a (spec `0015`, FR-ORG-03); los valores por defecto (14 días, 100 pendientes, 10/min) siguen provisionales hasta confirmarlos.

---

## OQ-027 — T-0701b: alcance del editor de roles
- Context: hoy los roles son solo lectura; spec `0012-role-editor.md` (DRAFT).
- Question: ¿Qué operaciones se permiten sobre `hub.role`?
- Options: A) Crear, editar nombre y permisos, y borrar. B) Solo editar roles existentes (sin crear ni borrar). C) A + clonar un rol preset.
- Recommendation: A. B no cubre tenants nuevos con roles propios; C se puede añadir luego sin cambiar el modelo.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (crear, editar y borrar). Spec `0012-role-editor.md` APPROVED.

## OQ-028 — T-0701b: borrar un rol en uso
- Context: `membership.role_id` e `invitation.role_id` son `ON DELETE SET NULL`: borrar un rol en uso dejaría a sus miembros sin ningún permiso en silencio.
- Question: ¿Qué hacer al borrar un rol con miembros o invitaciones pendientes?
- Options: A) Bloquear (`role_in_use`) hasta que el administrador reasigne a los miembros y revoque las invitaciones. B) Pedir un rol de destino y reasignar en la misma transacción. C) Permitirlo (miembros sin rol).
- Recommendation: A (simple y seguro; B se puede añadir después con una UI de reasignación). C descartada: cierra el acceso de personas sin aviso.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (borrar bloqueado (`role_in_use`)). Spec `0012-role-editor.md` APPROVED.

## OQ-029 — T-0701b: rol Owner protegido y anti-escalada
- Context: un editor de roles puede dar permisos a terceros o quitárselos a sí mismo; T-0701a ya aplica «sin escalada» y «último Owner» al asignar roles.
- Question: ¿Qué reglas se aplican al editar roles?
- Options: A) El rol Owner (con `*`) es inmutable e indeleble; solo se pueden conceder permisos que el actor posee y solo se editan roles cuyos permisos el actor posee; nadie puede quitarse `platform.users.manage` de un rol propio. B) Igual que A pero el Owner puede editar el rol Owner (excepto quedarse sin él). C) Sin restricción más allá de `platform.users.manage`.
- Recommendation: A. Garantiza que el tenant siempre tiene gestores y no abre escaladas. C descartada (un Admin podría concederse cualquier permiso editando su rol).
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (Owner inmutable, sin escalada, sin auto-bloqueo). Spec `0012-role-editor.md` APPROVED.

## OQ-030 — T-0701b: qué permisos son asignables
- Context: `config/rbac.json` define el catálogo; `hasPermission` entiende `*` y `dominio.*`.
- Question: ¿Se pueden asignar claves fuera del catálogo?
- Options: A) Solo claves del catálogo y comodines `dominio.*` de dominios del catálogo; nunca `*`. B) Texto libre (compatibilidad con módulos futuros). C) Solo claves exactas del catálogo, sin comodines.
- Recommendation: A. Evita errores tipográficos que serían permisos muertos y mantiene los presets (`platform.*`) válidos; los módulos nuevos añaden sus claves al catálogo.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción A (solo catálogo y comodines `dominio.*`, nunca `*`). Spec `0012-role-editor.md` APPROVED.

## OQ-031 — T-0701b: edición concurrente de un rol (opcional)
- Context: dos administradores pueden editar el mismo rol a la vez; el último guardado gana sin avisar.
- Question: ¿Se exige control optimista (`updated_at` como versión)?
- Options: A) No en el MVP (última escritura gana, ambas auditadas). B) Sí: el cliente envía `updatedAt`; si cambió, `CONFLICT` `stale_role`.
- Recommendation: B si el coste es bajo (una comparación en la misma transacción con bloqueo de fila); A si se prefiere simplicidad. No bloquea el resto.
- Status: RESOLVED — Aprobado por el propietario 2026-12-11: opción B (control optimista `stale_role` con versión de microsegundos). Spec `0012-role-editor.md` APPROVED.

## OQ-032 — T-0802a: contraste del color de acento de IA (`ai` #7C5CFF)
- Context: texto blanco sobre `bg-ai` da 4.34:1 (mínimo 4.5:1, WCAG 1.4.3). Afecta a 5 botones de agentes. El color está en `design/tokens.json`.
- Question: ¿Cómo se corrige?
- Options: A) Oscurecer el token `ai` a un valor que cumpla (p. ej. #6544F0: 5.77:1 con blanco), solo para fondos con texto. B) Mantener el token y usar un `ai-strong` solo en botones. C) Cambiar el texto del botón a oscuro (peor estética).
- Recommendation: B (no altera el color de marca ni los usos decorativos; un token nuevo explícito, sin ramas ad hoc). Valor exacto a confirmar con diseño.
- Status: RESOLVED — Aprobado por el propietario 2026-12-12: opción B (token `ai-strong` solo para botones con texto; valor exacto a validar con la medición de contraste, ≥ 4.5:1). Spec `0013` APPROVED.

## OQ-033 — `/documents` responde 500 en modo demo
- Context: **Verified** en el log de Next al auditar: «No QueryClient set, use QueryClientProvider to set one» en `app/[tenantSlug]/documents/page`. Es un defecto funcional (la página usa tRPC en cliente sin `TrpcProvider`, el mismo fallo que ya corregí en `admin/users`). **Unknown** si afecta también a producción: no lo he comprobado y no he tocado producción.
- Question: ¿Se corrige dentro de T-0802a o como tarea aparte?
- Options: A) Aparte (bug fix con su propio test; mantiene T-0802a solo de accesibilidad). B) Dentro de T-0802a como tarea 6.
- Recommendation: A, con prioridad alta: es un fallo de la página, no un detalle visual.
- Status: RESOLVED — Aprobado por el propietario 2026-12-12: opción A (tarea aparte, con su propio test y prioridad alta; fuera de T-0802a). Pendiente de abrir su spec/plan.

## OQ-034 — T-0606a: permiso `docs.view` en la página `/documents`
- Context: **Verified** por lectura: la página no comprueba `docs.view`; cualquier miembro del tenant que abra la URL vería la lista y los resúmenes/entidades extraídos (hoy oculto por el 500). El router sí exige el permiso. Regla del proyecto: permisos en backend, no solo en la UI.
- Question: ¿Se incluye la comprobación de permisos en esta corrección?
- Options: A) Sí: `docs.view` para ver la página y `docs.manage` para el panel de subida (patrón de `admin/users`). B) No: solo arreglar el 500 y abrir otra tarea para los permisos (deja un fallo de autorización visible al corregir el 500).
- Recommendation: A. Arreglar el 500 sin A dejaría expuesta la lista a miembros sin `docs.view`.
- Status: RESOLVED — Aprobado por el propietario 2026-12-12: opción A (`docs.view` para ver la página, `docs.manage` para el panel de subida). Spec `0014` APPROVED.

## OQ-035 — T-0702: alcance de «Company / branding / security settings»
- Context: **Verified**: ninguna spec define el alcance (solo la frase del backlog y de M7). La página actual es de solo lectura. No hay columnas ni tablas para marca ni seguridad. Qué significa «branding» y «seguridad» para el producto es **Unknown**.
- Question: ¿Qué se construye primero?
- Options: A) T-0702a: perfil de empresa (nombre) + política de invitaciones (caducidad y máximo de pendientes; cierra OQ-026 C); branding y seguridad quedan para tareas posteriores con su propia spec. B) A + branding (logo y color de acento): requiere almacenamiento y theming sobre tokens. C) A + seguridad (sesiones, MFA, dominios Entra): en gran parte es configuración de Entra/despliegue, no de la app. D) Todo junto.
- Recommendation: A: es lo único con base real hoy (nombre editable; OQ-026 C ya lo pedía), no depende de almacenamiento ni de Entra, y deja decidir marca/seguridad con requisitos concretos.
- Status: RESOLVED — Aprobado por el propietario 2026-12-12: opción A (T-0702a: nombre de la empresa + política de invitaciones; branding y seguridad en tareas posteriores con su propia spec). Spec `0015` APPROVED.

## OQ-036 — T-0702: dónde se guardan los ajustes
- Context: `hub.organization` es una tabla de plataforma sin RLS por tenant; añadir columnas ahí mezcla identidad del tenant con ajustes editables por el propio tenant.
- Question: ¿Columnas nuevas en `organization` o tabla nueva?
- Options: A) Tabla nueva `hub.org_setting` `@tenant` (una fila por tenant, `UNIQUE(tenant_id)`, RLS ENABLE + FORCE, versión por `updated_at`); el nombre sigue en `organization.name`. B) Columnas en `organization` (menos tablas, pero sin RLS por tenant y con más riesgo de que una consulta global toque ajustes). C) JSONB `settings` en `organization` (flexible, pero sin esquema ni validación en BD).
- Recommendation: A, con valores por defecto aplicados al leer (sin fila hasta el primer guardado).
- Status: RESOLVED — Aprobado por el propietario 2026-12-12: opción A (tabla nueva `hub.org_setting` `@tenant`, RLS ENABLE + FORCE). Spec `0015` APPROVED.

## OQ-037 — T-0702: quién puede editar
- Context: la página actual exige `platform.admin`. La política de invitaciones afecta a quién puede entrar, que ya gobierna `platform.users.manage`.
- Question: ¿Qué permisos se exigen?
- Options: A) Nombre: `platform.admin`; política de invitaciones: `platform.admin` **y** `platform.users.manage`. B) Todo con `platform.admin`. C) Todo con `platform.users.manage`.
- Recommendation: A (mínimo privilegio; cada ajuste se protege con el permiso de su dominio).
- Status: RESOLVED — Aprobado por el propietario 2026-12-12: opción A (nombre: `platform.admin`; política de invitaciones: `platform.admin` y `platform.users.manage`). Spec `0015` APPROVED.

## OQ-038 — T-0702: `slug` y `region`
- Context: el `slug` es la URL (`/app/<slug>/...`) y la clave con la que se resuelve el tenant; `region` es residencia de datos.
- Question: ¿Se pueden cambiar desde la UI?
- Options: A) No: inmutables (cambiarlos requiere un procedimiento operativo). B) `slug` editable con redirección (riesgo de enlaces rotos y de colisiones). C) Ambos editables (no recomendado: `region` implica mover datos).
- Recommendation: A.
- Status: RESOLVED — Aprobado por el propietario 2026-12-12: opción A (`slug` y `region` inmutables desde la UI). Spec `0015` APPROVED.


## OQ-039 — T-1054: destino de `ACCESS_KEY` al activar `AUTH_MODE=entra`
- Context: el middleware (`apps/web/src/middleware.ts`) es independiente de `AUTH_MODE`, falla cerrado sin `ACCESS_KEY` y no excluye `/login` ni `/api/auth/*`. Con `entra`, cada usuario necesitaría la clave del gate además de su cuenta Microsoft. Quitar `ACCESS_KEY` sin cambiar el código bloquea a todos. `0009` línea 112 prevé mantenerla como defensa en profundidad; ADR-006 deja su destino a la Fase D.
- Question: ¿Qué se hace con el gate en el cutover?
- Options: A) Mantenerlo durante el cutover y retirarlo después, en una tarea con spec propia, tras un periodo de login estable. B) Retirarlo en el mismo cutover (exige cambiar el middleware: excluir `/login` y `/api/auth/*`, y no fallar cerrado cuando `AUTH_MODE=entra`; más riesgo en un solo paso). C) Mantenerlo de forma permanente como segunda barrera.
- Recommendation: A.
- Status: RESOLVED — 2026-12-13: el propietario delegó la decisión en la recomendación del orquestador; se adopta la opción A (mantener el gate durante el cutover; retirada posterior en la tarea T-1056, con spec propia). La revisión de seguridad del CTO (P1 del plan de cutover) sigue pendiente y puede reabrir esta decisión. Referencia: `docs/runbooks/cutover-entra.md`.

## OQ-040 — Sign-in Entra: usuarios sin atributo `mail` rechazados con `missing_email` y mensaje genérico
- Context: prueba manual del 2026-12-13 en la preview de `claude/vigilant-franklin-k63kuv`. Un usuario de Entra creado sin el atributo `mail` (sin buzón ni licencia de correo) no recibe el claim `email` en el token. `decideSignIn` (`apps/web/src/lib/auth-signin.ts`) lo rechaza con `missing_email` **antes** de evaluar invitaciones, así que ni una invitación pendiente válida le permite entrar. La pantalla muestra el mensaje genérico `AccessDenied` («This account is not authorised… Ask an administrator to add you»), que no indica la causa real; solo se ve en el log del servidor (`sign-in rejected`, `reason: missing_email`). Al rellenar `mail` en Entra, el mismo usuario entró y la invitación se aceptó correctamente.
- Question: ¿Cómo se trata a un usuario de un tenant Entra permitido que no trae el claim `email`?
- Options: A) Mantener el rechazo, pero mostrar un mensaje específico (p. ej. «Tu cuenta de Microsoft no tiene email; pide a tu administrador que lo configure») y documentar en el runbook de alta que el usuario debe tener `mail`. B) Usar `preferred_username`/`upn` como email cuando falte `email`, solo para tenants de `AUTH_ALLOWED_ENTRA_TENANTS` (requiere revisión de seguridad frente a OQ-020: el UPN lo controla el administrador del tenant, pero cambia la regla de vinculación por email). C) Dejarlo como está y documentar solo el requisito operativo.
- Recommendation: A (no cambia la lógica de seguridad; elimina un diagnóstico confuso). B solo con spec propia y revisión del CTO.
- Status: RESOLVED — Aprobado por el propietario 2026-12-13 («arreglalo todo»): opción A. Implementado: `signInCallbackResult` (`apps/web/src/lib/auth-signin.ts`) redirige `missing_email` a `/login?error=MissingEmail` (Auth.js no crea sesión al redirigir); el resto de motivos siguen en `AccessDenied` genérico a propósito. Mensajes `auth.errors.MissingEmail` en EN y ES. Requisito del atributo `mail` documentado en `docs/runbooks/entra-login-setup.md` §1.5.

## OQ-041 — Recuperación del CRM sectorial: versión de `zod` y orden de la migración
- Context: la línea sectorial usa `zod` 4.6.7; `main` usa `zod` 3.25. Ver `docs/plans/sector-crm-recovery-plan.md`.
- Question: ¿Se adapta el código sectorial a `zod` 3 o se migra primero `main` a `zod` 4 como tarea propia?
- Options: A) Adaptar a `zod` 3 (menor riesgo, sin migrar versiones). B) Migrar `main` a `zod` 4 antes. 
- Recommendation: A.
- Status: RESOLVED — Aprobado por el propietario 2026-12-15 («Apruebo las tres A»): opción A. Implementado: adaptado a `zod` 3 (sin migrar versiones).

## OQ-042 — Recuperación del CRM sectorial: evolución de `crm_contact` en la base compartida
- Context: la rama añade `crm_contact.name` (con `UPDATE` de filas existentes), columnas nuevas y restricciones en `hub.role`/`hub.membership`.
- Question: ¿Se aprueba una migración aditiva `hub_025` que mantenga `first_name`/`last_name` y añada solo lo necesario, sin tocar `role`/`membership`, aplicada a `focgfmhgfmhmcbywwsej` con copia previa?
- Options: A) Sí, aditiva y mínima. B) Reutilizar `hub_023_crm_compat_existing` tal cual (más cambios en tablas de auth).
- Recommendation: A.
- Status: RESOLVED — Aprobado por el propietario 2026-12-15 («Apruebo las tres A»): opción A. Implementado: migración aditiva `hub_025` (más `hub_026`–`hub_033` para las tablas sectoriales); no toca `role`/`membership`; requiere copia previa y confirmación expresa antes de aplicarla a la base compartida.

## OQ-043 — Recuperación del CRM sectorial: autenticación
- Context: `0010-sector-crm.md` sustituye Entra por Supabase Auth; `main` usa Auth.js + Entra (ADR-006).
- Question: ¿Se mantiene Entra y se ignora esa parte de `0010-sector-crm.md`?
- Options: A) Mantener Entra. B) Volver a Supabase Auth.
- Recommendation: A.
- Status: RESOLVED — Aprobado por el propietario 2026-12-15 («Apruebo las tres A»): opción A. Implementado: se mantiene Entra (Auth.js); se ignora la parte Supabase Auth de `0010-sector-crm.md`.
