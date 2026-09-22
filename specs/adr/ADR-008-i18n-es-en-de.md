# ADR-008 — ES/EN/DE application localization

**Status:** ACCEPTED · **Date:** 2026-09-22

## Context

The application already ships an internal JSON-message localization layer for English and Spanish.
The production requirement adds German.

## Decision

Extend the existing layer rather than introducing another i18n dependency.

Supported locales: `en`, `es`, `de`.

Resolution order:
1. persisted authenticated user locale;
2. explicit locale cookie;
3. Accept-Language;
4. English fallback.

Message catalogs must have structural parity. A CI test compares keys across all locales.

## Consequences

- No duplicated route trees per locale.
- No hard-coded user-facing copy in newly completed flows.
- Existing hard-coded surfaces are migrated as part of M8.
