import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { middleware } from './middleware';

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('@/lib/supabase-middleware', () => ({ refreshSupabaseSession: mocks.refresh }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://project.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-public-key');
  vi.stubEnv('ACCESS_KEY', 'test-gate-key');
  mocks.refresh.mockResolvedValue({ response: NextResponse.next(), authenticated: false });
});
afterEach(() => vi.unstubAllEnvs());

describe('Supabase session admission', () => {
  it('admits a verified Supabase session without the legacy gate key', async () => {
    mocks.refresh.mockResolvedValue({ response: NextResponse.next(), authenticated: true });
    const response = await middleware(new NextRequest('https://hub.example/'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('location')).toBeNull();
  });
  it('redirects unauthenticated users to login when Supabase is configured', async () => {
    const response = await middleware(new NextRequest('https://hub.example/'));
    expect(new URL(response.headers.get('location')!).pathname).toBe('/login');
  });
  it('rejects API access even when a legacy shared key is presented', async () => {
    const response = await middleware(new NextRequest('https://hub.example/api/trpc/itsm.listTickets', {
      headers: { 'x-access-key': 'test-gate-key' },
    }));
    expect(response.status).toBe(401);
  });
  it('preserves the environment gate when Supabase is not configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    const response = await middleware(new NextRequest('https://hub.example/'));
    expect(new URL(response.headers.get('location')!).pathname).toBe('/gate');
  });
});
