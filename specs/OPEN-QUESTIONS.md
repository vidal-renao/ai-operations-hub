# Open Questions

> Agents append here instead of guessing. Format: question, context, options, recommended option. The CTO resolves by editing the relevant spec and removing the entry.

---

## OQ-001 — rls-check: convertir skip a hard-fail en Fase C

- Context: T-0104 (M1 / Fase C). En Fase A, `rls:check` detecta que `DATABASE_URL` no está definida y sale con código 0 emitiendo un WARNING visible. Esto es correcto para M0 pero NO debe quedar permanente.
- Question: ¿Cuándo exactamente (qué paso de Fase C) convertir el skip en `process.exit(1)`?
- Options: A) Inmediatamente después de `supabase link` y confirmar que `DATABASE_URL` existe en el entorno local. B) Tras `supabase db push` (las tablas existen y las políticas están aplicadas). C) Tras el primer `pnpm db:migrate` completo.
- Recommendation: B — en ese momento la DB existe, las políticas están aplicadas y el check tiene sentido semántico real. Añadir también `DATABASE_URL` como GitHub Actions secret (ver OQ-002) en el mismo paso.
- Status: OPEN — resolver en Fase C al ejecutar T-0104.
- TODO: En `packages/db/src/rls/check.ts`, eliminar el bloque `if (!DATABASE_URL)` y convertirlo en `throw new Error(...)` / `process.exit(1)`.

---

## OQ-002 — Añadir DATABASE_URL como secret en GitHub Actions (Fase C)

- Context: T-0007 ya crea el workflow CI (`.github/workflows/ci.yml`), pero `pnpm rls-check` pasa en modo skip mientras `DATABASE_URL` no sea un secret del repo.
- Question: ¿Qué URL usar en CI — directa o pooled (PgBouncer)?
- Options: A) `DATABASE_URL` directa (puerto 5432) para el check de RLS — más sencillo, las conexiones son cortas. B) `DATABASE_POOL_URL` pooled — misma que producción pero puede tener comportamiento diferente con `SET LOCAL`.
- Recommendation: A — el `rls-check` abre una sola conexión corta; usar la URL directa sin pooler es más limpio y evita problemas de `SET LOCAL` con PgBouncer.
- Status: OPEN — resolver en Fase C antes de `git push` con el check activo.
- TODO: `gh secret set DATABASE_URL --body "postgresql://..."` en el repo, y quitar el comentario en `ci.yml` (ver job `env` preparado en el workflow).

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
