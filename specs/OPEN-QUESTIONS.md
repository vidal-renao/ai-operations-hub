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

## OQ-003 — Alcance de revisión humana al adaptar el harness

- Contexto. La plantilla VIDAL exige intervención humana antes de consolidar o exportar. FR-AI-03 y el flujo de referencia aprobado automatizan creación, asignación y respuesta de tickets.
- Pregunta. Qué acciones deben requerir confirmación individual y cuáles podrán ejecutarse mediante automatizaciones previamente aprobadas.
- Opciones. A) Confirmar cada mutación. B) Aprobar previamente flujos acotados y confirmar acciones sensibles. C) Aplicar confirmación solo a funcionalidades nuevas.
- Recomendación. B, con permisos, límites y registro de auditoría por acción definidos en una especificación de producto.
- Estado. OPEN. La revisión técnica continúa sobre contratos aprobados existentes. La aprobación humana de producción sigue pendiente de Gate 1 y T-1054 cuando corresponda.
