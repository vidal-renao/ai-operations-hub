import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const mocks = vi.hoisted(() => ({ configured: vi.fn(), exchange: vi.fn() }));
vi.mock('@/lib/supabase-server', () => ({
  isSupabaseConfigured: mocks.configured,
  createSupabaseServerClient: async () => ({ auth: { exchangeCodeForSession: mocks.exchange } }),
}));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.configured.mockReturnValue(true);
  mocks.exchange.mockResolvedValue({ error: null });
});

describe('Supabase PKCE callback', () => {
  it('exchanges the code and returns to server-side company resolution', async () => {
    const response = await GET(new Request('https://hub.example/auth/callback?code=valid-code&next=https://elsewhere.invalid'));
    expect(mocks.exchange).toHaveBeenCalledWith('valid-code');
    expect(response.headers.get('location')).toBe('https://hub.example/');
  });
  it('does not exchange absent codes', async () => {
    const response = await GET(new Request('https://hub.example/auth/callback'));
    expect(mocks.exchange).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe('https://hub.example/login?error=callback');
  });
  it('rejects expired codes without exposing their details', async () => {
    mocks.exchange.mockResolvedValue({ error: { message: 'sensitive-detail' } });
    const response = await GET(new Request('https://hub.example/auth/callback?code=expired-code'));
    expect(response.headers.get('location')).toBe('https://hub.example/login?error=callback');
  });
});
