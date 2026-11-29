import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { TRPCError } from '@trpc/server';
import { getCrmCaller, parseCrmPage } from './data';
import { saveAccountAction, saveContactAction } from './actions';
import ContactsPage from './contacts/page';
import AccountsPage from './accounts/page';
import NewAccountPage from './accounts/new/page';
import ContactDetailPage from './contacts/[id]/page';
import NewContactPage from './contacts/new/page';
import AccountDetailPage from './accounts/[id]/page';

const mocks = vi.hoisted(() => ({
  requireTenantAccess: vi.fn(),
  createCaller: vi.fn(),
  listContacts: vi.fn(),
  getContact: vi.fn(),
  createContact: vi.fn(),
  updateContact: vi.fn(),
  listAccounts: vi.fn(),
  getAccount: vi.fn(),
  accountOptions: vi.fn(),
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  activityCaller: vi.fn(),
  listActivity: vi.fn(),
  getCrmDocuments: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('../authorize', () => ({ requireTenantAccess: mocks.requireTenantAccess }));
vi.mock('@/server/routers/crm', () => ({ crmRouter: { createCaller: mocks.createCaller } }));
vi.mock('@/server/routers/crm-activity', () => ({ crmActivityRouter: { createCaller: mocks.activityCaller } }));
vi.mock('./document-data', () => ({ getCrmDocuments: mocks.getCrmDocuments }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  notFound: () => { throw new Error('not-found'); },
}));
vi.mock('@/lib/i18n', () => ({ getTranslations: async () => (key: string) => key }));

const recordId = '11111111-1111-4111-8111-111111111111';
const accountId = '22222222-2222-4222-8222-222222222222';
const record = { id: recordId, name: 'Example contact', email: 'example@example.invalid', phone: '123', notes: 'Notes', accountId: null };
const session = { actorId: 'actor-id', tenantId: 'tenant-id', tenantSlug: 'hotel-demo', permissions: ['crm.record.view', 'crm.record.manage'] };
const caller = {
  contacts: { list: mocks.listContacts, get: mocks.getContact, create: mocks.createContact, update: mocks.updateContact },
  accounts: { list: mocks.listAccounts, get: mocks.getAccount, options: mocks.accountOptions, create: mocks.createAccount, update: mocks.updateAccount },
};

function form(): FormData {
  const data = new FormData();
  Object.entries({ tenantSlug: 'hotel-demo', id: '', name: 'Example contact', email: '', phone: '', notes: '', accountId: '' })
    .forEach(([key, value]) => data.set(key, value));
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('React', React);
  mocks.requireTenantAccess.mockResolvedValue(session);
  mocks.createCaller.mockReturnValue(caller);
  mocks.activityCaller.mockReturnValue({ list: mocks.listActivity });
  mocks.listActivity.mockResolvedValue([]);
  mocks.getCrmDocuments.mockResolvedValue(null);
  mocks.listContacts.mockResolvedValue([]);
  mocks.listAccounts.mockResolvedValue([]);
  mocks.getContact.mockResolvedValue(record);
  mocks.getAccount.mockResolvedValue({ ...record, name: 'Customer account' });
  mocks.accountOptions.mockResolvedValue([]);
  mocks.createContact.mockResolvedValue(record);
  mocks.updateContact.mockResolvedValue(record);
  mocks.createAccount.mockResolvedValue(record);
  mocks.updateAccount.mockResolvedValue(record);
});
afterEach(() => vi.unstubAllGlobals());

describe('CRM SSR access and permissions', () => {
  it('rejects an unauthenticated request before constructing its data caller', async () => {
    mocks.requireTenantAccess.mockRejectedValue(new Error('redirect:/login'));
    await expect(getCrmCaller('another-tenant')).rejects.toThrow('redirect:/login');
    expect(mocks.createCaller).not.toHaveBeenCalled();
  });

  it('derives the caller tenant, actor and permissions from the authorized session', async () => {
    await getCrmCaller('hotel-demo');
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('hotel-demo', 'crm.record.view');
    expect(mocks.createCaller).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', actorId: 'actor-id', userPermissions: session.permissions });
  });

  it('requires manage permission before loading account options for a new contact', async () => {
    mocks.requireTenantAccess.mockRejectedValue(new Error('not-found'));
    await expect(NewContactPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({}) }))
      .rejects.toThrow('not-found');
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('hotel-demo', 'crm.record.manage');
    expect(mocks.accountOptions).not.toHaveBeenCalled();
  });

  it('renders contact details without editable fields for read-only users', async () => {
    mocks.requireTenantAccess.mockResolvedValue({ ...session, permissions: ['crm.record.view'] });
    const page = await ContactDetailPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo', id: recordId }), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Example contact');
    expect(html).toContain('example@example.invalid');
    expect(html).not.toContain('<form');
    expect(mocks.accountOptions).not.toHaveBeenCalled();
  });

  it('renders account details without editable fields for read-only users', async () => {
    mocks.requireTenantAccess.mockResolvedValue({ ...session, permissions: ['crm.record.view'] });
    const page = await AccountDetailPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo', id: accountId }), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Customer account');
    expect(html).not.toContain('<form');
  });

  it('shows tenant-scoped, paginated activity for an account without its audit payload', async () => {
    mocks.listActivity.mockResolvedValue([{
      id: '33333333-3333-4333-8333-333333333333', action: 'crm.account.create',
      actorId: 'actor-id', createdAt: '2026-01-01T12:00:00.000Z',
    }]);
    const page = await AccountDetailPage({
      params: Promise.resolve({ tenantSlug: 'hotel-demo', id: accountId }),
      searchParams: Promise.resolve({ activityPage: '2' }),
    });
    expect(mocks.listActivity).toHaveBeenCalledWith({
      tenantSlug: 'hotel-demo', entityType: 'crm_account', entityId: accountId, limit: 21, offset: 40,
    });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('2026-01-01 12:00 UTC');
    expect(html).toContain('actor-id');
    expect(html).not.toContain('audit payload');
  });

  it('loads document links only after the CRM record is authorized and found', async () => {
    await AccountDetailPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo', id: accountId }), searchParams: Promise.resolve({ documentQuery: 'contract' }) });
    expect(mocks.getCrmDocuments).toHaveBeenCalledWith(session, 'account', accountId, { documentQuery: 'contract' });
    mocks.getCrmDocuments.mockClear();
    mocks.getAccount.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(AccountDetailPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo', id: accountId }), searchParams: Promise.resolve({}) })).rejects.toThrow('not-found');
    expect(mocks.getCrmDocuments).not.toHaveBeenCalled();
  });

  it('hides a missing or cross-tenant contact', async () => {
    mocks.getContact.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(ContactDetailPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo', id: recordId }), searchParams: Promise.resolve({}) }))
      .rejects.toThrow('not-found');
  });
});

describe('CRM search and pagination', () => {
  it('requests one extra record to detect next page while showing 20', async () => {
    mocks.listContacts.mockResolvedValue(Array.from({ length: 21 }, (_, index) => ({ ...record, id: `id-${index}`, name: `Contact ${index}` })));
    const page = await ContactsPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({ q: '  Guest  ', page: '2' }) });
    expect(mocks.listContacts).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', query: 'Guest', limit: 21, offset: 40 });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Contact 19');
    expect(html).not.toContain('Contact 20');
    expect(html).toContain('q=Guest&amp;page=3');
  });

  it.each(['-1', 'Infinity', 'NaN', '1.5', '1e99'])(
    'normalizes unsafe page input %s', (value) => expect(parseCrmPage(value)).toBe(0),
  );
});

describe('CRM server action boundaries', () => {
  it('checks manage permission before mutating data', async () => {
    mocks.requireTenantAccess.mockRejectedValue(new Error('not-found'));
    await expect(saveContactAction(form())).rejects.toThrow('not-found');
    expect(mocks.createContact).not.toHaveBeenCalled();
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('hotel-demo', 'crm.record.manage');
  });

  it('rejects a tampered tenant before creating a caller or writing', async () => {
    const data = form();
    data.set('tenantSlug', 'other-tenant');
    mocks.requireTenantAccess.mockRejectedValue(new Error('redirect:/login'));
    await expect(saveAccountAction(data)).rejects.toThrow('redirect:/login');
    expect(mocks.createCaller).not.toHaveBeenCalled();
    expect(mocks.createAccount).not.toHaveBeenCalled();
  });

  it('converts empty optional fields to null and redirects to the saved contact', async () => {
    await expect(saveContactAction(form())).rejects.toThrow(`redirect:/app/hotel-demo/crm/contacts/${recordId}`);
    expect(mocks.createContact).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', name: 'Example contact', email: null, phone: null, notes: null, accountId: null });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/app/hotel-demo/crm/contacts');
  });

  it('retains the associated account when editing a contact', async () => {
    const data = form();
    data.set('id', recordId);
    data.set('accountId', accountId);
    await expect(saveContactAction(data)).rejects.toThrow(`redirect:/app/hotel-demo/crm/contacts/${recordId}`);
    expect(mocks.updateContact).toHaveBeenCalledWith(expect.objectContaining({ id: recordId, accountId, tenantSlug: 'hotel-demo' }));
    expect(mocks.createContact).not.toHaveBeenCalled();
  });

  it('rejects an invalid email without calling a mutation', async () => {
    const data = form();
    data.set('email', 'invalid');
    await expect(saveAccountAction(data)).rejects.toThrow('redirect:/app/hotel-demo/crm/accounts/new?error=invalid');
    expect(mocks.createAccount).not.toHaveBeenCalled();
  });

  it('does not expose internal exception details to the form', async () => {
    mocks.createAccount.mockRejectedValue(new Error('sensitive database error'));
    await expect(saveAccountAction(form())).rejects.toThrow('redirect:/app/hotel-demo/crm/accounts/new?error=save_failed');
  });
});


describe('CRM HTTP query boundaries and unavailable module', () => {
  it.each([ContactsPage, AccountsPage])('rejects repeated search parameters before querying records', async (Page) => {
    await expect(Page({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({ q: ['a', 'b'] }) }))
      .rejects.toThrow('not-found');
    expect(mocks.listContacts).not.toHaveBeenCalled();
    expect(mocks.listAccounts).not.toHaveBeenCalled();
  });

  it.each([ContactsPage, AccountsPage])('rejects search input above the API length limit', async (Page) => {
    await expect(Page({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({ q: 'a'.repeat(321) }) }))
      .rejects.toThrow('not-found');
    expect(mocks.listContacts).not.toHaveBeenCalled();
    expect(mocks.listAccounts).not.toHaveBeenCalled();
  });

  it('rejects repeated page parameters before querying records', async () => {
    await expect(ContactsPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({ page: ['0', '1'] }) }))
      .rejects.toThrow('not-found');
    expect(mocks.listContacts).not.toHaveBeenCalled();
  });

  it('hides the contacts list when CRM is unavailable', async () => {
    mocks.listContacts.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(ContactsPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({}) }))
      .rejects.toThrow('not-found');
  });

  it('hides the accounts list when CRM is unavailable', async () => {
    mocks.listAccounts.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(AccountsPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({}) }))
      .rejects.toThrow('not-found');
  });

  it('hides the new contact form when CRM is unavailable', async () => {
    mocks.accountOptions.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(NewContactPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({}) }))
      .rejects.toThrow('not-found');
  });

  it('hides the new account form when CRM is unavailable', async () => {
    mocks.listAccounts.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(NewAccountPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({}) }))
      .rejects.toThrow('not-found');
  });

  it('propagates unexpected query errors', async () => {
    const error = new Error('database unavailable');
    mocks.listContacts.mockRejectedValue(error);
    await expect(ContactsPage({ params: Promise.resolve({ tenantSlug: 'hotel-demo' }), searchParams: Promise.resolve({}) }))
      .rejects.toBe(error);
  });

  it('shows a validation error for API BAD_REQUEST responses', async () => {
    mocks.createAccount.mockRejectedValue(new TRPCError({ code: 'BAD_REQUEST', message: 'name too long' }));
    await expect(saveAccountAction(form())).rejects.toThrow('redirect:/app/hotel-demo/crm/accounts/new?error=invalid');
  });
});
