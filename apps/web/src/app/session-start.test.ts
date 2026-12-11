import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from './page';
import LoginPage from './login/page';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getOrganizationBySlug: vi.fn(),
  getUser: vi.fn(),
  signOutAction: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ getSession: mocks.getSession }));
vi.mock('@hub/db', () => ({ getOrganizationBySlug: mocks.getOrganizationBySlug }));
vi.mock('@/lib/supabase-server', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock('@/lib/i18n', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('./auth/actions', () => ({ signInAction: vi.fn(), signOutAction: mocks.signOutAction }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
}));

const session = { actorId: 'user-id', tenantId: 'tenant-id', tenantSlug: 'hotel-a', permissions: ['*'] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('React', React);
  mocks.getSession.mockResolvedValue(session);
  mocks.getOrganizationBySlug.mockResolvedValue({ id: 'tenant-id', activeModules: ['crm', 'itsm', 'documents'] });
});
afterEach(() => vi.unstubAllGlobals());

describe('Authenticated start routes', () => {
  it.each([
    ['owner', ['*'], '/dashboard'],
    ['CRM manager', ['crm.record.manage'], '/crm/contacts'],
    ['client portal', ['itsm.ticket.view', 'docs.view'], '/itsm/tickets'],
  ])('sends a %s from home to an accessible screen', async (_role, permissions, path) => {
    mocks.getSession.mockResolvedValue({ ...session, permissions });
    await expect(HomePage()).rejects.toThrow(`redirect:/app/hotel-a${path}`);
  });

  it('redirects a user with no accessible module from home to permissions feedback', async () => {
    mocks.getSession.mockResolvedValue({ ...session, permissions: [] });
    await expect(HomePage()).rejects.toThrow('redirect:/login?error=permissions');
  });

  it('sends a signed-in CRM manager visiting login to CRM', async () => {
    mocks.getSession.mockResolvedValue({ ...session, permissions: ['crm.record.manage'] });
    await expect(LoginPage({ searchParams: Promise.resolve({}) }))
      .rejects.toThrow('redirect:/app/hotel-a/crm/contacts');
  });

  it('renders permissions feedback and sign out without redirecting an empty role again', async () => {
    mocks.getSession.mockResolvedValue({ ...session, permissions: [] });
    const page = await LoginPage({ searchParams: Promise.resolve({ error: 'permissions' }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('access_title');
    expect(html).toContain('permissions_error');
    expect(html).toContain('signout');
    expect(html).not.toContain('type="password"');
    const serialized = JSON.stringify(page, (_key, value: unknown) => value === mocks.signOutAction ? 'sign-out-action' : value);
    expect(serialized).toContain('sign-out-action');
  });
});
