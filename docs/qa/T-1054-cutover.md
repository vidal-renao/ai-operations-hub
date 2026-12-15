# T-1054 — Cutover a `AUTH_MODE=entra` en producción: evidencia (2026-12-15)

Etiquetas: **Verified** · **Implemented** · **Pending** · **Unknown**.
Plan de referencia: `docs/runbooks/cutover-entra.md`. Autorización: orden expresa del propietario en la sesión del 2026-12-15 («Activa el login real con Microsoft en producción»). **La revisión de seguridad del CTO (P1) sigue Pending**; este registro no la sustituye.

## Qué se hizo
- **Implemented** — App de Entra «AI Operations Hub»: URI de redirección de producción `https://ai-operations-hub-zeta.vercel.app/api/auth/callback/microsoft-entra-id` registrado junto a los de la preview y local. Claim opcional `email` en el token ID: ya existía. Secreto de cliente nuevo para producción (caduca **2027-12-15**; renovar antes). Cuenta multiinquilino («Mehrere Organisationen»): la restricción real es `AUTH_ALLOWED_ENTRA_TENANTS`.
- **Implemented** — Variables en Vercel (solo Production; las secretas como `sensitive`): `AUTH_URL`, `AUTH_MICROSOFT_ENTRA_ID_ID`, `AUTH_ALLOWED_ENTRA_TENANTS`, `AUTH_MICROSOFT_ENTRA_ID_SECRET`, `AUTH_SECRET`; después `AUTH_MODE=entra` y redespliegue (`dpl_EwqQAKEXo2RkVeKC9ycqaxsY26qL`, commit `ab1ecaf`). Valores no registrados aquí. La API de Vercel no permite a Claude listar ni leer las variables (403): el estado de las variables lo confirmó el propietario.
- **Implemented** — Membresía Owner de la cuenta administradora en `grand-vista-hotel` (no existía; sin ella el login real daba 404). Auditoría `iam.membership.provision`, actor `manual:owner-approved`. Antes de este cambio la cuenta era Owner de `novatech-msp` y `demo-real-estate`.

## Evidencia de aceptación
- **Verified** (informado por el propietario, no reproducido por Claude): login real con Microsoft en producción tras el gate; aterriza en `grand-vista-hotel` con menú completo, «Sign out» y «Switch organisation», y ve las cinco reservas `[Demo]` en `/hotel/reservations`.
- **Verified** (Vercel MCP): despliegue `dpl_EwqQAKEXo2RkVeKC9ycqaxsY26qL` en `READY`, sin logs de error, fatal ni warning en la ventana posterior al redespliegue.
- **Verified**: el gate sigue activo (`/login` sin clave devuelve la pantalla del gate).

## Pendiente del checklist (`entra-login-setup.md` §4 / cutover §3 paso 5)
- **Pending**: login con el mismo usuario en `novatech-msp` y `demo-real-estate`.
- **Pending**: cierre de sesión (fila de `hub.session` eliminada y cookie antigua inválida).
- **Pending**: tenant ajeno → 404 (páginas) / 403 (tRPC); usuario sin `hub.user` → `unknown_user`; usuario de tenant no permitido → rechazado.
- **Pending**: logs sin PII/secretos sobre tráfico real; `/api/health/cron` y heartbeat tras el cambio (**Unknown**).
- **Observación (causa Verified, 2026-12-15)**: `grand-vista-hotel` tenía `itsm` en `active_modules` (cambio hecho a las 18:14 UTC desde el Marketplace; autor Unknown, sin rastro de auditoría). `resolveNavigation` funciona como diseñado: el menú sale de los módulos activos. Hallazgo asociado: `toggleModuleAction` no comprobaba sesión, pertenencia ni permiso, ni auditaba ni validaba dependencias (P1 para la revisión del CTO). **Implemented** en rama aparte `claude/marketplace-auth-*` (pendiente de PR/validación): sesión + membresía + `platform.marketplace.manage`, Zod, dependencias, transacción con bloqueo y auditoría `iam.org.modules`. Reversión de datos del hotel (quitar `itsm`): **Pending** de decisión del propietario.

## Rollback
`AUTH_MODE=demo` en Vercel (Production) y redespliegue. Volver a `demo` devuelve acceso total a quien tenga la clave del gate. Las membresías no se deshacen.

## Limpieza pendiente (fuera del repo)
- Revocar el token de Vercel creado para cargar variables; eliminar los secretos «Produccion» sobrantes en Entra (conservar el original y el último).
- **Incidente de higiene:** durante la sesión se pegó en el chat una `DATABASE_URL` con contraseña en claro. Decisión de rotación pendiente del propietario; la base `focgfmhgfmhmcbywwsej` se comparte con otras apps, así que rotarla exige actualizar todas las cadenas de conexión a la vez.
