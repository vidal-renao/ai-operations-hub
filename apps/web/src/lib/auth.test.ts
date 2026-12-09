import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSession } from './auth';

const mocks = vi.hoisted(() => ({
  configured: vi.fn(), getUser: vi.fn(), getMembership: vi.fn(),
}));
vi.mock('./supabase-server', () => ({
  isSupabaseConfigured: mocks.configured,
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock('@hub/db', () => ({ getSupabaseMembership: mocks.getMembership }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.configured.mockReturnValue(true);
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'verified-supabase-id' } }, error: null });
  mocks.getMembership.mockResolvedValue({
    actorId: 'hub-user-id', tenantId: 'tenant-id', tenantSlug: 'hotel-a', permissions: ['crm.record.view'],
  });
});

describe('FR-CRMSEC-02/03 — verified Supabase identity and single company', () => {
  it('fails closed when Supabase is not configured', async () => {
    mocks.configured.mockReturnValue(false);
    await expect(getSession()).resolves.toBeNull();
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.getMembership).not.toHaveBeenCalled();
  });

  it('rejects an absent or expired session before querying business membership', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'expired' } });
    await expect(getSession()).resolves.toBeNull();
    expect(mocks.getMembership).not.toHaveBeenCalled();
  });

  it('rejects unlinked identities and invalid memberships', async () => {
    mocks.getMembership.mockResolvedValue(null);
    await expect(getSession()).resolves.toBeNull();
  });

  it('uses the verified provider id and stored permissions', async () => {
    const session = await getSession({ tenantSlug: 'hotel-a' });
    expect(mocks.getMembership).toHaveBeenCalledWith('verified-supabase-id');
    expect(session).toEqual({
      actorId: 'hub-user-id', tenantId: 'tenant-id', tenantSlug: 'hotel-a', permissions: ['crm.record.view'],
    });
  });

  it('rejects another company even when its slug is supplied by the caller', async () => {
    await expect(getSession({ tenantSlug: 'hotel-b' })).resolves.toBeNull();
  });

  it('resolves the assigned company when the caller supplies no slug', async () => {
    await expect(getSession()).resolves.toMatchObject({ tenantSlug: 'hotel-a' });
  });

  it('preserves an empty permission set without an owner fallback', async () => {
    mocks.getMembership.mockResolvedValue({
      actorId: 'hub-user-id', tenantId: 'tenant-id', tenantSlug: 'hotel-a', permissions: [],
    });
    await expect(getSession()).resolves.toMatchObject({ permissions: [] });
  });
});
