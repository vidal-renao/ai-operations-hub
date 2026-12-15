import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@/lib/auth';

const notFound = vi.fn((): never => { throw new Error('NEXT_NOT_FOUND'); });
const redirect = vi.fn((url: string): never => { throw new Error(`NEXT_REDIRECT:${url}`); });
const revalidatePath = vi.fn();
const getSession = vi.fn<() => Promise<Session>>();
const setOrganizationModules = vi.fn();
const getOrganizationBySlug = vi.fn(async () => ({ id: 'org-1', slug: 'hotel' }));
const withTenant = vi.fn(async (_id: string, fn: (db: unknown) => unknown) => fn({}));

vi.mock('next/navigation', () => ({ notFound, redirect }));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/lib/auth', () => ({ getSession }));
vi.mock('@hub/db', () => ({ getOrganizationBySlug, setOrganizationModules, withTenant }));

const { toggleModuleAction } = await import('./actions');

const form = (o: Record<string, string>): FormData => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const valid = { tenantSlug: 'hotel', moduleId: 'itsm', activate: '1' };
const session = (over: Partial<Session>): Session =>
  ({ actorId: 'a', permissions: [], authenticated: true, member: true, ...over });

describe('toggleModuleAction (Marketplace)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setOrganizationModules.mockResolvedValue({ ok: true, before: [], after: ['itsm'] });
  });

  it('unauthenticated → /login, nothing written', async () => {
    getSession.mockResolvedValue(session({ authenticated: false }));
    await expect(toggleModuleAction(form(valid))).rejects.toThrow('NEXT_REDIRECT:/login');
    expect(setOrganizationModules).not.toHaveBeenCalled();
  });

  it('non-member (foreign or unknown tenant) → 404, nothing written', async () => {
    getSession.mockResolvedValue(session({ member: false, permissions: ['*'] }));
    await expect(toggleModuleAction(form(valid))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(setOrganizationModules).not.toHaveBeenCalled();
  });

  it('member without platform.marketplace.manage → forbidden, nothing written', async () => {
    getSession.mockResolvedValue(session({ permissions: ['platform.admin', 'itsm.ticket.view'] }));
    await expect(toggleModuleAction(form(valid))).rejects.toThrow('forbidden');
    expect(setOrganizationModules).not.toHaveBeenCalled();
  });

  it('malformed input is rejected before touching the session or the DB', async () => {
    await expect(toggleModuleAction(form({ ...valid, activate: 'yes' }))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(toggleModuleAction(form({ tenantSlug: 'hotel' }))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getSession).not.toHaveBeenCalled();
    expect(setOrganizationModules).not.toHaveBeenCalled();
  });

  it('permitted member: writes in one tenant transaction and revalidates the layout', async () => {
    getSession.mockResolvedValue(session({ permissions: ['platform.marketplace.manage'] }));
    await toggleModuleAction(form(valid));
    expect(withTenant).toHaveBeenCalledWith('org-1', expect.any(Function));
    expect(setOrganizationModules).toHaveBeenCalledTimes(1);
    expect(revalidatePath).toHaveBeenCalledWith('/app/hotel', 'layout');
  });

  it('wildcard owner is allowed', async () => {
    getSession.mockResolvedValue(session({ permissions: ['*'] }));
    await toggleModuleAction(form(valid));
    expect(setOrganizationModules).toHaveBeenCalledTimes(1);
  });

  it('a rule rejection (dependencies) redirects back with the reason and does not revalidate', async () => {
    getSession.mockResolvedValue(session({ permissions: ['*'] }));
    setOrganizationModules.mockResolvedValue({ ok: false, reason: 'rejected', detail: 'missing_dependencies:crm' });
    await expect(toggleModuleAction(form({ ...valid, moduleId: 'hotel' })))
      .rejects.toThrow('NEXT_REDIRECT:/app/hotel/marketplace?error=missing_dependencies%3Acrm');
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
