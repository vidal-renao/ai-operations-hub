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
- Configura `DATABASE_URL` como secreto de GitHub Actions con el login runtime sometido a RLS. Las tareas privilegiadas requieren su propia conexión.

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

## OQ-004 — Transición del CRM presente en Production al CRM sectorial

- Contexto. El SHA de Production usa tres tablas CRM que ya existen en el Supabase compartido. Los consumidores de esa versión y del candidato esperan campos, estados, nulabilidad y reglas de borrado distintos. El catálogo se inspeccionó en solo lectura.
- Pregunta. Qué campos y estados se preservan durante la transición y qué regla de borrado aplica al desvincular empresas y contactos en cada versión.
- Opciones. A) Evolución aditiva compatible con ambos SHAs durante el corte, con eliminación posterior de la compatibilidad en otra ventana. B) Sustitución coordinada en una ventana que detenga las escrituras y compruebe una recuperación completa antes de reabrir el servicio.
- Recomendación. A, con mapeo de campos y estados aprobado, comprobaciones de ambos SHAs y garantías de reversión web.
- Decisión del propietario (2026-12-09). A: evolución aditiva compatible con el SHA actual de Production y el CRM sectorial durante el corte; retirar compatibilidad solo en otra ventana. Esta aprobación autoriza preparar el mapeo y ensayar ambos contratos, no presupone que ya estén resueltos los campos, estados ni la regla de borrado.
- Decisión funcional del propietario (2026-12-09). Durante la transición, solicitar nombre y apellidos por separado en contactos y empresa, etapa, importe y moneda explícitos en oportunidades. Conservar esos datos para ambos contratos; no inferir apellidos ni valores comerciales.
- Estado. ESTRATEGIA Y CAMPOS OBLIGATORIOS APROBADOS. La rama `feat/crm-integration` implementa un puente aditivo local y preserva las acciones de borrado del contrato desplegado (`SET NULL` al quitar empresa de contacto o contacto de oportunidad; `RESTRICT` para la empresa de una oportunidad). La prueba local ejercita escrituras del router desplegado y lecturas del router sectorial sobre las mismas filas. La regla definitiva de borrado y la comprobación con ambos SHAs desplegados siguen pendientes. El lote compartido y la promoción siguen bloqueados hasta disponer de backup recuperable, conexiones verificadas, Preview autenticada y gates.

## OQ-005 — Precio y confirmación de la reserva hotelera desde la web

- Contexto. El propietario pidió mantener la reserva por teléfono gestionada por recepción y añadir una página para que el huésped reserve desde casa. La automatización con agentes de IA se revisará más adelante.
- Flujo previsto. Cada hotel habilita su página. El huésped elige fechas, ve tipos de habitación disponibles y facilita sus datos al terminar, sin crear una cuenta. Si el tipo elegido se agota, la página muestra alternativas disponibles para esas fechas. La confirmación debe volver a comprobar el inventario en la misma transacción que registra la reserva, con el bloqueo que ya usa recepción. La página muestra datos de disponibilidad y precios del hotel, sin exponer fichas de huéspedes ni reservas existentes.
- Pregunta. ¿Se confirma al instante con una tarifa por noche configurada por tipo de habitación y sin cobro web en esta primera versión?
- Opciones. Confirmación al precio publicado o solicitud en línea para que recepción cotice y confirme.
- Recomendación. Confirmación inmediata con tarifa explícita y total visible. Una habitación solo se ofrece para reserva directa cuando tiene una tarifa configurada.
- Decisión del propietario (2026-12-10). Confirmación inmediata, con total visible calculado a partir de la tarifa por noche que configure el hotel y sin cobro en línea en la primera versión.
- Estado. APROBADA. Primera validación en el Preview aislado con Grand Vista Hotel.
