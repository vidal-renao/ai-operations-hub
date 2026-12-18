# Runbook — Real Microsoft Entra ID login (T-1053)

Status: **Proposed** (prepared 2026-12-11; no Entra round trip has been executed). Production stays on `AUTH_MODE=demo`
until the CTO approves the cutover (T-1054). Design: `specs/adr/ADR-006-real-auth-authjs-entra.md`.

## 0. What the owner must provide (never in chat or the repo)
| Item | Where it comes from | Where it goes |
|---|---|---|
| Application (client) ID | Entra app registration → Overview | `AUTH_MICROSOFT_ENTRA_ID_ID` |
| Client secret **value** (not the secret ID) | Certificates & secrets (shown once) | `AUTH_MICROSOFT_ENTRA_ID_SECRET` |
| `AUTH_SECRET` (≥ 32 chars, random) | `openssl rand -base64 32` | `AUTH_SECRET` |
| Allowed Entra tenant ids (Directory ID, UUID) | Entra → Overview of each allowed directory | `AUTH_ALLOWED_ENTRA_TENANTS` (comma-separated; empty = nobody, OQ-020 A) |
| Public URL of the deployment | Vercel / domain | `AUTH_URL` |

Secrets go to the host's secret store (Vercel env vars / `request_credential`), never to Git, logs or chat.
Use separate values per environment (local, preview, production).

## 1. Register the Entra app (Microsoft Entra admin center → App registrations → New registration)
1. **Supported account types:** "Accounts in any organizational directory (Multitenant)" — ADR-006 uses the `common`
   endpoint; the allowlist (`AUTH_ALLOWED_ENTRA_TENANTS`) is what restricts who can actually sign in.
   If only one directory will ever sign in, a single-tenant registration is stricter, but then set
   `AUTH_MICROSOFT_ENTRA_ID_ISSUER=https://login.microsoftonline.com/<tenant-id>/v2.0` (the preflight warns about it).
2. **Redirect URI:** platform **Web**, value printed by `pnpm --filter @hub/web auth:preflight`:
   `<AUTH_URL>/api/auth/callback/microsoft-entra-id`. Register one per environment (e.g. `http://localhost:3000/...` for local).
3. **Certificates & secrets → New client secret:** copy the **Value** immediately. Choose an expiry and note the renewal date
   (an expired secret = login outage; calendar it).
4. **API permissions:** Auth.js requests the scopes `openid profile email User.Read` (Microsoft Graph, delegated). Entra adds
   them by default on registration. Whether other organisations' users may consent themselves depends on each directory's
   consent policy — **Unknown** until tested with a real foreign tenant.
5. **Token configuration → Add optional claim → token type ID → `email`.** The app requires the `email` claim to link the
   first login (`auth-signin.ts`; without it the reason is `missing_email`). Accept the prompt to enable the Graph `email` permission.
   Entra fills this claim from the user's **`mail` attribute**: a user created without a mailbox/licence has no `mail`, never
   receives the claim and cannot sign in even with a valid invitation; `/login` then shows the `MissingEmail` message (OQ-040).
   Fix it in Entra (Users → the user → Properties → Email, or Graph `PATCH /users/{upn}` with `{"mail": "<upn>"}`).
   Source for the optional claim: Microsoft Learn, "How to provide optional claims to your Microsoft Entra app". The `mail`
   requirement was observed in a real login on 2026-12-13 (OQ-040).

## 2. Prepare data (the login does NOT create users — OQ-018 A)
A user can sign in only if `hub.user` already exists with the same email **and** an ACTIVE `hub.membership` in some tenant.
Tenant administrators can now invite users from `/app/<tenant>/admin/users` (T-0701a, ADR-007; needs migration `hub_023` applied; **applied on the shared Supabase on 2026-12-12**, code deployment still pending): the invitee signs in with that Microsoft account and the membership is created at login; no email is sent, share the `/login` URL. `provision-users` stays as the **bootstrap / emergency path** (e.g. the very first Owner, who cannot be invited by anyone). **Implemented:** `pnpm --filter @hub/db provision-users <file.json>` (format: `docs/runbooks/first-users.example.json`;
keep the real file with real emails **outside the repo**).
- Default is a **dry run** that prints the plan and the target DB host; nothing is written.
- Writing needs `--apply --confirm-host <host>` (must equal the host in `DATABASE_URL`, so a wrong target fails closed).
- It never creates tenants or roles, never modifies an existing membership (different role or non-active status = conflict, apply refused),
  is idempotent, writes one audit entry per membership (`iam.membership.provision`, no email in the payload) and re-checks the result after applying.
- Run it against the shared Supabase project **only with explicit CTO approval**.
## 3. Configure and run the offline pre-flight
```bash
AUTH_MODE=entra AUTH_URL=https://<host> AUTH_SECRET=… AUTH_MICROSOFT_ENTRA_ID_ID=… \
AUTH_MICROSOFT_ENTRA_ID_SECRET=… AUTH_ALLOWED_ENTRA_TENANTS=<tid>[,<tid>] DATABASE_URL=… \
  pnpm --filter @hub/web auth:preflight
```
It validates names/format only, prints no values and makes no network call. It must end with "Pre-flight passed".
On Vercel, `AUTH_URL`/trusted host are derived automatically; elsewhere set `AUTH_TRUST_HOST=true` behind a trusted proxy.

## 4. First real login — acceptance checklist (record evidence in `docs/qa/`)
Run on **local or a preview**, with a throwaway DB or an approved one — not production.
- [ ] `/login` shows the Microsoft button; click → Microsoft sign-in → returns to `/` (picker / dashboard).
- [ ] A user with membership lands on their tenant; `hub.session` has 1 row whose token is a 64-char hash (not the cookie value).
- [ ] A user from a tenant **not** in `AUTH_ALLOWED_ENTRA_TENANTS` is rejected (log reason `tenant_not_allowed`).
- [ ] A Microsoft user with no `hub.user` is rejected (`unknown_user`); no row is created.
- [ ] A member of tenant A requesting tenant B → 404 (pages), 403 (tRPC, Copilot).
- [ ] Sign-out deletes the `hub.session` row and clears the cookie; the old cookie no longer works.
- [ ] Personal Microsoft accounts (no `tid` of an allowed directory) are rejected.
- [ ] No secret, token or email appears in server logs.

## 5. Not covered / still pending
- CTO security review of ADR-006; decision on `hub.user.auth_user_id` (R3).
- Cutover to `AUTH_MODE=entra` in production (T-1054) with rollback = set `AUTH_MODE=demo` and redeploy.
- Pre-binding via invitation: only the optional `expected_entra_tid` exists (OQ-023 A, ADR-007); `oid` is not pre-bound. Identity key is still Auth.js `sub`. Accepting an invitation with a real Entra login is **not tested** (**Pending**).
- Validation on PG17 and CI (**Unknown**).

## 6. Preview estable para probar el login real (2026-12-14)

Producción corre en `AUTH_MODE=demo` hasta el cutover (T-1054), así que el login real solo se prueba en una preview. La variable `AUTH_URL` del ámbito Preview y la URI de retorno registrada en Entra apuntan al alias de la rama `claude/vigilant-franklin-k63kuv` (`ai-operations-hub-git-claude-vigil-6f97c9-vidal-renaos-projects.vercel.app`). Por eso esa rama debe existir y tener un despliegue propio; no la borres mientras se use este flujo. Si hay que probar desde otra rama, la `AUTH_URL` de esa preview y su URI de retorno tienen que coincidir (pendiente: `AUTH_URL` por rama). **Unknown:** el valor actual de `AUTH_URL` (la API de Vercel devuelve 403 al listar variables).
