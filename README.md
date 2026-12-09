# AI Operations Hub — Multi-tenant AI-native operations platform (Next.js, Supabase, RLS)

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%2016%20%2B%20pgvector-3ECF8E?logo=supabase&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle_ORM-typed_SQL-C5F74F)
![Vercel](https://img.shields.io/badge/Vercel-deployed-000000?logo=vercel)

> One codebase, one deployment: each company gets its own navigation, modules, roles and AI agents from a tenant configuration, with Postgres Row-Level Security on every tenant-scoped table.

**Resumen (ES):** Plataforma operativa multi-tenant con IA integrada. Cada empresa elige una plantilla por sector, activa módulos y define roles; el menú, los permisos y los agentes se derivan de su configuración, no de código. Aislamiento entre tenants con RLS en PostgreSQL.

## The problem

Operations software for different industries usually means one fork per customer. Each fork drifts, permissions get hard-coded, and AI features end up as separate pages that do not know the customer's data.

## The approach

- **Configuration over customization:** every difference between tenants is a configuration flag or a database row, never a code branch.
- **Multi-tenant isolation by default:** RLS on every tenant-scoped table; the design goal is that no query crosses a tenant boundary.
- **Menu as a function:** `menu = f(industry, activeModules, role, permissions)`.
- **AI as an ambient layer:** assistant features are available inside every module and grounded on that tenant's data.
- **Trust surfaces:** audit logs, RBAC and AI grounding indicators are part of the product design.

## Features (as documented in the repository)

| Area | Description |
|---|---|
| Industry templates | Initial templates for hotel, IT/MSP and legal operations; demo tenants seeded by `pnpm db:seed`. |
| Module marketplace | Modules are activated per tenant from a module registry (`/packages/modules`). |
| Roles and permissions | RBAC configured in `config/rbac.json`. |
| AI layer | Provider-agnostic gateway (`@hub/ai`); Anthropic model configured per agent, with cost tagging and audit. |
| Document intelligence and search | Listed as part of the ambient AI layer in the product design. `[PENDIENTE DE CONFIRMAR: estado de implementación de cada módulo]` |
| Background jobs | Postgres queue driven by `pg_cron` (see `specs/adr/ADR-001`). |

## Tech stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router), React, TypeScript strict |
| Database | Supabase PostgreSQL 16 with `pgvector` |
| ORM and migrations | Drizzle ORM |
| API | tRPC (internal); REST/OpenAPI for external use is planned |
| UI | Tailwind CSS and design tokens (`/design`) |
| Infrastructure | Vercel (web), Supabase (database, storage), GitHub Actions |

## Architecture

```
/specs           SDD specifications (source of truth)
/design          design tokens and component contracts
/apps/web        Next.js app (UI, tRPC, REST)
/packages/db     Drizzle schema, migrations, RLS policies
/packages/ai     AI gateway, embeddings, agent runtime
/packages/modules module registry and per-module manifests
/packages/ui     shared component library
/config          module.registry.json, industry.templates.json, rbac.json
```

The project follows Spec-Driven Development: a milestone starts only when its specification is no longer marked `DRAFT`.

## Getting started

```bash
pnpm install
pnpm db:seed        # seeds three demo tenants; requires DATABASE_URL
pnpm dev
pnpm verify         # typecheck, lint, tests and RLS check
pnpm rls-check      # RLS introspection and cross-tenant tests
```

Copy `.env.example` to `.env.local` and fill in your own values. Never commit real values.

## Security and privacy

- **Authentication status:** today the application uses a demo-mode access gate. Supabase Auth / SSO is planned (T-0105). Do not treat the current deployment as an authenticated production system. `[PENDIENTE DE CONFIRMAR: alcance de cualquier despliegue público]`
- **Tenant isolation:** RLS policies are part of the migrations; `pnpm rls-check` runs introspection and cross-tenant tests.
- **Demo data:** the seeded tenants are fictitious demonstration data.
- **Secrets:** keys belong in environment variables and are not stored in the repository.

## Status

Under active development. The specification files in `/specs` describe the planned milestones and their state. `[PENDIENTE DE CONFIRMAR: estado actual por milestone]`

## Author

Built by **Vidal Reñao Lopelo** · [Portfolio](https://vidal-pro-portfolio.vercel.app/en) · [LinkedIn](https://www.linkedin.com/in/vidalrenao/)

## License

© VIDAL ECOSYSTEM. All rights reserved.
