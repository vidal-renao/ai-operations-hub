import { describe, expect, it } from 'vitest';
import { bypassSessionGate } from './session-gate';

describe('web session gate routing', () => {
  it.each([
    '/',
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/auth/callback',
    '/auth/confirm',
    '/api/auth/login',
    '/api/cron/workflow-runner',
    '/api/health/cron',
    '/api/v1/openapi',
    '/api/v1/health',
    '/api/v1/tickets',
    '/api/billing/stripe/webhook',
  ])('bypasses the cookie gate for %s', (path) => {
    expect(bypassSessionGate(path)).toBe(true);
  });

  it.each([
    '/app/acme/dashboard',
    '/api/trpc/itsm.listTickets',
    '/api/admin/api-keys',
    '/api/onboarding',
    '/api/preferences/locale',
    '/api/copilot/stream',
    '/api/billing/stripe/anything-else',
  ])('keeps the Supabase session gate for %s', (path) => {
    expect(bypassSessionGate(path)).toBe(false);
  });
});
