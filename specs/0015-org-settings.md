# 0015 — Ajustes de la organización (T-0702)

**Status:** APPROVED (propietario, 2026-12-12; OQ-035..OQ-038 → A, A, A, A) · **T-0702a implementada y verificada en local** (ADR-009). Alcance: **T-0702a**. Plan: `docs/plans/T-0702a-org-settings-plan.md`.
**Etiquetas:** Verified = comprobado hoy en el repo · Proposed · Pending · Unknown.

## 1. Contexto (Verified, repo)
- `specs/0005-tasks.md` T-0702: «Company / branding / security settings. — read-only org profile page shipped [30fa0bf]; editing pending.» No existe más descripción: **el alcance no está definido en ninguna spec** (solo la frase de `0004-plan.md` M7: «branding, security»).
- Página actual `admin/settings`: solo lectura, protegida por `platform.admin`; muestra `name`, `slug`, `industry`, `plan`, `status`, `region`, `active_modules`.
- `hub.organization` es una tabla **de plataforma** (no `@tenant`): columnas `id, name, slug (unique), industry, active_modules text[], plan, status, region, created_at, updated_at`. No hay columnas de ajustes, marca ni seguridad. Su acceso desde la app es por rol de servicio/`getDb()` (`getOrganizationBySlug`, `updateOrganizationModules`); `hub_021` retiró el SELECT de `anon`.
- Ya se edita algo de la organización: `updateOrganizationModules` desde Marketplace (permiso `platform.marketplace.manage`).
- Permisos existentes: `platform.admin` («Administer tenant»), `platform.users.manage`, `platform.billing.manage`, `platform.marketplace.manage`, `platform.audit.view`.
- La localización es **por petición** (cabecera `Accept-Language`); no hay idioma por usuario ni por organización guardado (el campo `user.locale` existe pero la app no lo usa: **Verified** por `i18n.ts`, solo lectura de `Accept-Language`). Hoy las fechas del producto se muestran en `Europe/Zurich` fijo en `admin/users`.
- Límites de invitaciones (14 días, 100 pendientes, 10/min) son constantes de código; OQ-026 C los dejaba «configurables por tenant (requiere T-0702)».
- `region` es residencia de datos (`eu-central-1`): cambiarla **no** es un ajuste, es una migración de datos.
- Un cambio de esquema exige migración; las migraciones **no se aplican al Supabase compartido sin aprobación expresa** (como `hub_023`, aplicada el 2026-12-12 con aprobación expresa).

**Unknown:** qué quiere el propietario como «branding» y «seguridad» concretos (logo, color, política de sesiones, MFA, dominios permitidos…); si hay clientes reales esperando algo concreto; qué parte de la seguridad vive en Entra (MFA, acceso condicional) y no en la app.

## 2. Decisiones necesarias (resumen; detalle en `OPEN-QUESTIONS.md`)
| OQ | Tema | Recomendación |
|---|---|---|
| OQ-035 | Alcance de T-0702 | Dividir: **T-0702a** perfil de empresa + política de invitaciones; branding y seguridad en tareas posteriores |
| OQ-036 | Dónde se guardan los ajustes | Tabla nueva `@tenant` con RLS (no columnas en `organization`) |
| OQ-037 | Quién puede editar | `platform.admin`; la política de invitaciones solo con `platform.users.manage` también |
| OQ-038 | Identificador (`slug`) y región | `slug` y `region` inmutables desde la UI |

## 3. Requisitos (EARS) — alcance T-0702a (OQ-035 A)
| ID | Requisito | Criterios de aceptación |
|---|---|---|
| FR-ORG-01 | Cuando un miembro con `platform.admin` edite el nombre de la empresa, el sistema deberá guardarlo y auditarlo. | Nombre recortado, 1–80 caracteres sin caracteres de control; efecto inmediato en cabecera y menú; audit `iam.org.update` con valor anterior y nuevo del nombre (sin datos personales) |
| FR-ORG-02 | El sistema no deberá permitir editar `slug`, `region`, `plan`, `status`, `industry` ni `active_modules` desde esta pantalla. | Sin controles ni parámetros en el router (rechazo Zod estricto); se siguen mostrando solo lectura |
| FR-ORG-03 | Cuando un administrador configure la política de invitaciones (caducidad en días; máximo de pendientes), el sistema deberá aplicarla a las invitaciones nuevas. | Caducidad 1–30 días (defecto 14), pendientes 1–500 (defecto 100); las invitaciones ya creadas no cambian; el límite por minuto sigue fijo (10); valores fuera de rango → error de campo; audit |
| FR-ORG-04 | El sistema deberá mostrar el estado actual y avisar si otro administrador cambió los ajustes mientras se editaba. | Control optimista como en roles (`stale_settings`, versión con microsegundos) |
| FR-ORG-05 | El sistema deberá comprobar los permisos en el backend y no revelar datos de otro tenant. | `FORBIDDEN` sin permiso; otro tenant 404; cross-tenant: un admin de A no lee ni escribe ajustes de B (test que falla sin RLS/filtro) |
| NFR-ORG-01 | Accesibilidad e i18n: ES/EN, etiquetas, errores en el campo con foco, `role=alert` solo con error, teclado, 390 px, contraste ≥ 4.5:1 | Guarda de contraste y axe sin violaciones propias |
| NFR-ORG-02 | Cambios de esquema controlados | Migración nueva (`hub_024` previsto), aplicada solo en local/CI; **no** se aplica al Supabase compartido sin aprobación |

## 4. Fuera de alcance (propuesto)
Logo y color de marca (requieren almacenamiento y theming sobre tokens: otra spec); MFA, sesiones, dominios/tenants Entra permitidos y SSO/SCIM (en gran parte son configuración de Entra o de despliegue, no de la app); idioma y zona horaria por organización (requieren primero decidir idioma por usuario); facturación (T-0704); API keys (T-0703); cambio de `slug`/`region`; borrado de la organización.

## 5. Casos límite
Nombre solo con espacios; dos ediciones simultáneas; administrador que reduce la caducidad con invitaciones ya creadas (no se tocan); límite de pendientes por debajo de las pendientes actuales (permitido; solo bloquea nuevas); organización sin fila de ajustes (se usan los valores por defecto sin escribir al leer); usuario con `platform.admin` pero sin `platform.users.manage` editando la política de invitaciones (OQ-037).

## 6. Seguridad y datos
Minimizar superficie: tabla `@tenant` con RLS ENABLE + FORCE y test cross-tenant; el router usa `permissionProcedure` y Zod estricto de entrada/salida; auditoría en la misma transacción; el nombre editable no se usa como identificador. nDSG: los ajustes no contienen datos personales. Rollback: `DROP TABLE` de la tabla nueva (sin dependencias entrantes) y volver a leer los valores por defecto.

## 7. Estrategia de validación (TDD)
Planificador/validador puro con tests (rangos, nombre); repositorio con BD real (concurrencia, `stale_settings`, cross-tenant); router con sesiones reales (`AUTH_MODE=entra`); E2E Playwright (demo y permisos reales); axe + teclado + 390 px; `pnpm verify`. La política de invitaciones se prueba extremo a extremo (cambiar caducidad → la invitación nueva caduca en esa fecha).
