import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signInAction, signUpAction, setupCompanyAction, signOutAction } from './actions';

const mocks = vi.hoisted(() => ({
  configured: vi.fn(), signIn: vi.fn(), signUp: vi.fn(), getUser: vi.fn(), signOut: vi.fn(), provision: vi.fn(),
}));
vi.mock('next/navigation', () => ({ redirect: (target: string) => { throw new Error(`redirect:${target}`); } }));
vi.mock('@/lib/supabase-server', () => ({
  isSupabaseConfigured: mocks.configured,
  createSupabaseServerClient: async () => ({ auth: {
    signInWithPassword: mocks.signIn, signUp: mocks.signUp, getUser: mocks.getUser, signOut: mocks.signOut,
  } }),
}));
vi.mock('@hub/db', () => ({ provisionOrganizationForUser: mocks.provision }));

afterEach(() => vi.unstubAllEnvs());

function form(values: Record<string, string>): FormData {
  const body = new FormData();
  for (const [key, value] of Object.entries(values)) body.set(key, value);
  return body;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('APP_URL', 'https://hub.example');
  mocks.configured.mockReturnValue(true);
  mocks.signIn.mockResolvedValue({ error: null });
  mocks.signUp.mockResolvedValue({ data: { session: null }, error: null });
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'verified-id', email: 'owner@example.com' } }, error: null });
  mocks.provision.mockResolvedValue({ tenantSlug: 'workspace-one' });
  mocks.signOut.mockResolvedValue({ error: null });
});

describe('Supabase registration and single-company setup', () => {
  it('rejects invalid credentials before calling Supabase', async () => {
    await expect(signInAction(form({ email: 'invalid', password: '' }))).rejects.toThrow('redirect:/login?error=credentials');
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it('logs in through Supabase and redirects through server-side company resolution', async () => {
    await expect(signInAction(form({ email: 'owner@example.com', password: 'test-password' }))).rejects.toThrow('redirect:/');
    expect(mocks.signIn).toHaveBeenCalledWith({ email: 'owner@example.com', password: 'test-password' });
  });

  it('does not disclose provider errors or passwords', async () => {
    mocks.signIn.mockResolvedValue({ error: { message: 'sensitive-provider-detail' } });
    await expect(signInAction(form({ email: 'owner@example.com', password: 'test-password' }))).rejects.toThrow('redirect:/login?error=credentials');
  });

  it('does not attempt authentication when configuration is absent', async () => {
    mocks.configured.mockReturnValue(false);
    await expect(signInAction(form({ email: 'owner@example.com', password: 'test-password' }))).rejects.toThrow('redirect:/login?error=configuration');
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it('requests email verification before granting business access', async () => {
    await expect(signUpAction(form({ email: 'owner@example.com', password: 'test-password' }))).rejects.toThrow('redirect:/login?notice=verify');
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: 'owner@example.com', password: 'test-password',
      options: { emailRedirectTo: 'https://hub.example/auth/callback' },
    });
    expect(mocks.provision).not.toHaveBeenCalled();
  });

  it('rejects unsupported sectors before accessing identity or the database', async () => {
    await expect(setupCompanyAction(form({ name: 'Example', industry: 'legal' }))).rejects.toThrow('redirect:/setup?error=invalid');
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.provision).not.toHaveBeenCalled();
  });

  it('rejects company creation without a verified Supabase identity', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'expired' } });
    await expect(setupCompanyAction(form({ name: 'Example', industry: 'hotel' }))).rejects.toThrow('redirect:/login');
    expect(mocks.provision).not.toHaveBeenCalled();
  });

  it.each(['hotel', 'real_estate', 'it_msp'])('creates only a new company for the verified user in %s', async (industry) => {
    await expect(setupCompanyAction(form({
      name: 'Example', industry, tenantId: 'other-company', authUserId: 'spoofed-id', email: 'spoofed@example.com',
    }))).rejects.toThrow('redirect:/app/workspace-one/dashboard');
    expect(mocks.provision).toHaveBeenCalledWith(expect.objectContaining({
      authUserId: 'verified-id', email: 'owner@example.com', name: 'Example', industry,
    }));
    expect(mocks.provision.mock.calls[0]![0]).not.toHaveProperty('tenantId');
    expect(mocks.provision.mock.calls[0]![0].activeModules).toContain('crm');
  });

  it('handles a rejected database provisioning without exposing details', async () => {
    mocks.provision.mockRejectedValue(new Error('private-database-error'));
    await expect(setupCompanyAction(form({ name: 'Example', industry: 'hotel' }))).rejects.toThrow('redirect:/setup?error=provision');
  });

  it('signs out only this application session in the shared Supabase project', async () => {
    await expect(signOutAction()).rejects.toThrow('redirect:/login');
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
