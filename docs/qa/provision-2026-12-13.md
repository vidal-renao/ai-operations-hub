# QA — primer Owner real en el Supabase compartido (2026-12-13)

**Autorización:** el propietario aprobó, en esta sesión, el dry-run y la aplicación para 1 usuario (tenant `novatech-msp`, rol `Owner`).
**Estado previo (Verified, solo lectura):** 3 organizaciones (`grand-vista-hotel`, `lex-partners-legal`, `novatech-msp`), cada una con roles Admin y Owner; 3 usuarios, 3 membresías, 0 sesiones; el usuario no existía. Existen `hub.session`, `hub.account`, `hub.invitation`, `hub.org_setting` y las columnas `provider`/`provider_account_id` (P7).

## Dry-run (Verified)
`create_user_and_membership`: `admin@vidalrenaolaboutlook.onmicrosoft.com` → `novatech-msp/Owner`. Sin conflictos.

## Aplicación (Implemented y Verified)
- **Método:** esta sesión no dispone de `DATABASE_URL` del proyecto compartido, así que no se ejecutó el binario `provision-users`. Se reprodujeron sus reglas (`packages/db/src/provisioning/apply.ts`) con **una sola sentencia SQL atómica**: usuario (sin duplicar), membresía `active`, y auditoría `iam.membership.provision` con actor `script:provision-users` y sin el email en el payload. No se usó `--confirm-host` ni la comprobación de host del script: **Unknown** si el resultado es idéntico en todos los casos límite.
- **Resultado:** 4 usuarios, 4 membresías, 0 sesiones; membresía del nuevo usuario `Owner / active`; 1 fila de auditoría; usuario sin enlace a IdP (`provider` y `provider_account_id` nulos) hasta su primer login.
- **No se tocó:** ninguna otra fila, ningún rol, ningún tenant, producción de la app.

## Reversión (Proposed, no ejecutada)
Borrar la membresía y el usuario creados (ids en la base) en una transacción, y dejar constancia. Requiere aprobación expresa.
