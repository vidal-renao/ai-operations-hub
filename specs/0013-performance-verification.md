# 0013 — Performance verification harness

**Status:** APPROVED · **Date:** 2026-09-23

## Purpose

Provide a repeatable measurement for NFR-PERF-01 without inventing performance evidence.
The harness measures only authenticated tenant traffic when valid credentials are explicitly supplied.

## Contract

- Dashboard p95 threshold: **< 1500 ms**.
- Search p95 threshold: **< 800 ms**.
- Default sample: 100 requests, concurrency 10; both are configurable.
- Dashboard requires `PERF_TENANT_SLUG` + `PERF_SESSION_COOKIE`.
- Search requires a real scoped `PERF_API_KEY`.
- If no valid scenario can be measured, the script exits non-zero rather than reporting success.
- Secrets are environment-only and must never be committed or printed.

## Command

`PERF_BASE_URL=https://... PERF_TENANT_SLUG=... PERF_SESSION_COOKIE='...' PERF_API_KEY='...' pnpm perf:load`

## Scale interpretation

NFR-SCALE-01 is primarily architectural: all product queries remain tenant-scoped through RLS and explicit tenant filters; no request enumerates tenants. The load harness validates latency, not a literal 10,000-tenant production population.
