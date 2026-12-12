# QA — T-0702a: ajustes de la organización

**Fecha:** 2026-12-12 · **Entorno:** local, PG16 efímero; build de producción en `AUTH_MODE=demo` y `AUTH_MODE=entra`. No es producción ni el Supabase compartido (`hub_024` se aplicó allí después, el 2026-12-12, con aprobación expresa; esta tabla es de las pruebas locales).

| Comprobación | Resultado |
|---|---|
| Planificador `settings/plan.test.ts` | 27 passed; 5 mutaciones detectadas |
| Repositorio `org-settings.integration.test.ts` | 12 passed; sin bloqueo de fila → falla el test de carrera determinista; política `USING (true)` → fallan 2 |
| Invitaciones usan la política (rojo → verde) | 14 días por defecto; la caducidad nueva solo afecta a invitaciones nuevas; el máximo guardado bloquea con `pending_limit` |
| Router `settings-router.integration.test.ts` | 6 passed (cookies reales, `entra`); mutación de permiso detectada |
| `form-errors` + paridad i18n ES/EN | 7 + 2 nuevos tests |
| E2E demo `settings.spec.ts` | 8 passed (ES/EN: carga sin alertas, errores con foco, renombrar con Enter, política) |
| E2E `entra` `settings-permissions.spec.ts` | 4 passed (Viewer sin acceso, otro tenant 404, Admin sin `users.manage` ve la política solo lectura, Owner edita, `stale_settings` con dos contextos) |
| Regresión `platform`/`roles`/`invitations`/`documents` | 46 passed |
| axe (ES/EN, 1280/390; inicial, error de nombre, error de política) | 0 violaciones, sin desbordamiento horizontal |
| `pnpm verify` | exit 0; 74 archivos, 850 tests, 1 omitido; `rls-check` OK |

## Hallazgo corregido durante la validación
El E2E mostró que el mensaje «guardado» desaparecía: el formulario se remonta (`key`) al refrescar los datos. El estado del mensaje pasó al componente padre; verificado con el E2E.

## No cubierto (Unknown)
CI/PG17; pruebas contra el Supabase compartido con la UI (solo se verificó el esquema tras aplicar la migración); lector de pantalla; caché del nombre en Vercel; revisión de seguridad del CTO.
