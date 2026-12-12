# Requisitos verificables del harness

Fecha de revisión 2026-11-29. Esta matriz traduce contratos existentes de `/specs` a EARS. Los requisitos originales y sus ADR siguen siendo la fuente del producto. La auditoría solicitada por el propietario inicia esta adaptación.

| ID | Requisito EARS | Contrato existente | Criterio QA y estado |
|---|---|---|---|
| EARS-SEC-001 | WHEN se desbloquea el acceso, THE SYSTEM SHALL redirigir únicamente a una ruta del mismo origen. | T-0S01, contrato de `api/gate/route.ts` | Las variantes con barra inversa y controles regresan a `/`. Prueba de ruta y fixtures sintéticos, reproducida en rojo y verde. |
| EARS-SEC-002 | WHEN un usuario solicita datos de una empresa, THE SYSTEM SHALL verificar su pertenencia antes de consultar sus datos. | NFR-SEC-01/02, 0010, ADR-007 | Las pruebas de contexto, tRPC, SSR y sesión rechazan la empresa ajena. Pendiente login completo y prueba con Supabase remoto. |
| EARS-SEC-003 | WHEN una consulta opera sobre datos de empresa, THE SYSTEM SHALL aplicar aislamiento con el rol efectivo de la aplicación. | NFR-SEC-01, T-0103/0104 | Guardas del rol runtime y regresión en PostgreSQL efímero de lecturas/escrituras cruzadas correctas. Pendiente prueba del esquema completo remoto. |
| EARS-AI-001 | WHEN una IA propone una acción, THE SYSTEM SHALL respetar el permiso del usuario y el límite del agente. | FR-AI-02, 0008 | `agent/runtime.test.ts` comprueba intersección de permisos. La revisión humana de nuevas acciones debe definirse en su especificación. |
| EARS-API-001 | WHEN se recibe una petición Copilot malformada, THE SYSTEM SHALL rechazarla antes de acceder a DB o proveedores IA. | CLAUDE.md, validación Zod en cada frontera | Pruebas de ruta con null, tipos y roles inválidos, más contrato SSE válido con mocks. |
| EARS-CRM-001 | WHEN un usuario gestiona registros CRM, THE SYSTEM SHALL comprobar empresa y permisos y escribir el cambio con su auditoría en una transacción. | FR-CRMCORE-01/03, NFR-CRMCORE-01/04 | Pruebas de router y PostgreSQL local para ID/relación ajena y rollback de alta y edición. |
| EARS-OPS-001 | IF falta DATABASE_URL o DATABASE_SERVICE_URL, THE SYSTEM SHALL declarar fallida la verificación RLS. | OQ-001, T-0104 | `pnpm verify` falla explícitamente en rls-check, comprobado. |
| EARS-OPS-002 | WHEN se cambia una dependencia, THE SYSTEM SHALL conservar una instalación reproducible y verificar sus consumidores. | CLAUDE.md, definición de terminado | Instalación congelada, tipos, lint, pruebas y build. Next actualizado. Build pendiente de acceso a Google Fonts. |

Los fixtures actuales de redirección son casos sintéticos de seguridad. El JSON de ejemplo de la plantilla tampoco representa validación con datos reales. Gate 0 sigue pendiente de casos reales anonimizados aprobados por el propietario.

## Reconciliación de trazabilidad — 2026-12-12
Los ocho IDs existentes y sus criterios se conservan. EARS-SEC-002/003 → ADR-007, 0010, T-1053 y T-0104; EARS-CRM-001 → 0011 y H-10–13; EARS-AI-001 → OQ-003 abierta, sin modificar automatizaciones; EARS-OPS-001 → baseline y roles de desarrollo pendientes; EARS-OPS-002 → H-07, resultados históricos de build en MEMORY (fuentes locales), no nueva ejecución. EARS-SEC-001 y EARS-API-001 conservan sus pruebas de contrato. No se añaden requisitos de producto ni se declaran aceptados casos reales. Gate 0/1 y T-1054 pendientes.
