# E2E de sectores con Supabase Auth local

**Spec:** `apps/web/e2e/sectors-auth.spec.ts` (opt-in con `E2E_SUPABASE_AUTH=1`).
Cubre, para hotel, inmobiliaria e IT/MSP: registro → `/setup` → todas las páginas del menú
(200), `/documents`, flujo hotelero (habitación, reserva pública sin doble venta, fechas
inválidas), aislamiento entre empresas y cierre/inicio de sesión.

**Nunca contra producción**: registra usuarios de prueba.

## Entorno necesario

1. PostgreSQL con `supabase/baseline/hub_structure.sql` + `supabase/migrations/hub_023..031`
   (`scripts/ci-db-init.sh`, que crea `hub_crm_runtime` y deja el rol de servicio).
2. Un servidor Supabase Auth (GoTrue) con `GOTRUE_MAILER_AUTOCONFIRM=true`, accesible en
   `NEXT_PUBLIC_SUPABASE_URL` (la API pública debe responder en `/auth/v1/...`; si se ejecuta
   GoTrue en solitario, anteponer un proxy que quite el prefijo `/auth/v1`).
3. Variables: `DATABASE_URL` (rol runtime), `DATABASE_SERVICE_URL`, `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL`.
4. `pnpm build && pnpm start` y, en otra terminal:

```bash
cd apps/web
E2E_SUPABASE_AUTH=1 E2E_BASE_URL=http://127.0.0.1:3360 PW_LOCAL_CHROMIUM=1 \
  pnpm exec playwright test e2e/sectors-auth.spec.ts
```

Si `ACCESS_KEY` está activa, la puerta `/gate` bloqueará el test: no definirla en este entorno.

## Estado

- **Verified** (auditoría manual equivalente, commit `a9192a3`): los flujos que cubre el spec.
- **Unknown**: ejecución del spec en CI (no está en el workflow; es opt-in).
