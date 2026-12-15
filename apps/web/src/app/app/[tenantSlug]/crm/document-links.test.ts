import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRPCError } from '@trpc/server';
import { getCrmDocuments } from './document-data';
import { attachCrmDocumentAction, detachCrmDocumentAction } from './document-actions';
import { CrmDocumentLinks } from '@/components/crm/document-links';

const mocks = vi.hoisted(() => ({
  requireTenantAccess: vi.fn(), createCaller: vi.fn(),
  list: vi.fn(), available: vi.fn(), attach: vi.fn(), detach: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock('../authorize', () => ({ requireTenantAccess: mocks.requireTenantAccess }));
vi.mock('@/server/routers/crm', () => ({ crmRouter: { createCaller: vi.fn(() => ({})) } }));
vi.mock('@/server/routers/crm-document', () => ({ crmDocumentRouter: { createCaller: mocks.createCaller } }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  notFound: () => { throw new Error('not-found'); },
}));

const targetId = '11111111-1111-4111-8111-111111111111';
const documentId = '22222222-2222-4222-8222-222222222222';
const linkId = '33333333-3333-4333-8333-333333333333';
const session = { actorId: 'actor-id', tenantId: 'tenant-id', tenantSlug: 'hotel-demo', permissions: ['crm.record.manage', 'docs.view'] };
const linked = { id: linkId, documentId, filename: 'Contract.pdf', mime: 'application/pdf', status: 'indexed', createdBy: 'actor-id', createdAt: '2026-11-29T12:00:00.000Z' };
const available = { id: documentId, filename: 'Contract.pdf', mime: 'application/pdf', status: 'indexed', createdAt: '2026-11-29T12:00:00.000Z' };
const caller = { list: mocks.list, available: mocks.available, attach: mocks.attach, detach: mocks.detach };

function form(): FormData {
  const data = new FormData();
  Object.entries({ tenantSlug: 'hotel-demo', targetType: 'account', targetId, documentId, linkId }).forEach(([key, value]) => data.set(key, value));
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('React', React);
  mocks.requireTenantAccess.mockResolvedValue(session);
  mocks.createCaller.mockReturnValue(caller);
  mocks.list.mockResolvedValue([linked]);
  mocks.available.mockResolvedValue([available]);
  mocks.attach.mockResolvedValue({ id: linkId, documentId });
  mocks.detach.mockResolvedValue({ id: linkId });
});
afterEach(() => vi.unstubAllGlobals());

describe('CRM linked document data and permissions', () => {
  it('does not query document metadata without docs.view', async () => {
    await expect(getCrmDocuments({ ...session, permissions: ['crm.record.manage'] }, 'account', targetId, {})).resolves.toBeNull();
    expect(mocks.createCaller).not.toHaveBeenCalled();
  });

  it('does not query linked documents without CRM access', async () => {
    await expect(getCrmDocuments({ ...session, permissions: ['docs.view'] }, 'account', targetId, {})).resolves.toBeNull();
    expect(mocks.createCaller).not.toHaveBeenCalled();
  });

  it('allows read-only users to see links without loading the selector or exposing mutation forms', async () => {
    const data = await getCrmDocuments({ ...session, permissions: ['crm.record.view', 'docs.view'] }, 'account', targetId, {});
    expect(data?.canManage).toBe(false);
    expect(mocks.available).not.toHaveBeenCalled();
    const html = renderToStaticMarkup(React.createElement(CrmDocumentLinks, { ...data!, basePath: `/app/hotel-demo/crm/accounts/${targetId}`, t: (key) => key }));
    expect(html).toContain('Contract.pdf');
    expect(html).not.toContain('<form');
  });

  it('omits the block when CRM or documents are unavailable', async () => {
    mocks.list.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(getCrmDocuments(session, 'account', targetId, {})).resolves.toBeNull();
    expect(mocks.available).not.toHaveBeenCalled();
  });

  it('propagates unexpected service failures', async () => {
    const error = new Error('database unavailable');
    mocks.list.mockRejectedValue(error);
    await expect(getCrmDocuments(session, 'account', targetId, {})).rejects.toBe(error);
  });

  it('paginates both lists and keeps the document search in the available-page links', async () => {
    mocks.list.mockResolvedValue(Array.from({ length: 21 }, (_, index) => ({ ...linked, id: `link-${index}`, documentId: `linked-${index}`, filename: `Linked ${index}.pdf` })));
    mocks.available.mockResolvedValue(Array.from({ length: 21 }, (_, index) => ({ ...available, id: `doc-${index}`, filename: `Available ${index}.pdf` })));
    const data = await getCrmDocuments(session, 'contact', targetId, { documentsPage: '1', documentPage: '2', documentQuery: 'Contract' });
    expect(mocks.list).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', targetType: 'contact', targetId, limit: 21, offset: 20 });
    expect(mocks.available).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', query: 'Contract', limit: 21, offset: 40 });
    const html = renderToStaticMarkup(React.createElement(CrmDocumentLinks, { ...data!, basePath: `/app/hotel-demo/crm/contacts/${targetId}`, t: (key) => key }));
    expect(html).toContain('Linked 19.pdf');
    expect(html).not.toContain('Linked 20.pdf');
    expect(html).toContain('Available 19.pdf');
    expect(html).not.toContain('Available 20.pdf');
    expect(html).toContain('documentsPage=1&amp;documentPage=3&amp;documentQuery=Contract');
  });

  it('rejects repeated search parameters before querying documents', async () => {
    await expect(getCrmDocuments(session, 'contact', targetId, { documentQuery: ['first', 'second'] })).rejects.toThrow('not-found');
    expect(mocks.list).not.toHaveBeenCalled();
  });
});

describe('CRM document link actions', () => {
  it('checks manage authorization before accessing the document router', async () => {
    mocks.requireTenantAccess.mockRejectedValue(new Error('not-found'));
    await expect(attachCrmDocumentAction(form())).rejects.toThrow('not-found');
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('hotel-demo', 'crm.record.manage');
    expect(mocks.createCaller).not.toHaveBeenCalled();
    expect(mocks.attach).not.toHaveBeenCalled();
  });

  it('rejects a CRM manager who cannot view documents', async () => {
    mocks.requireTenantAccess.mockResolvedValue({ ...session, permissions: ['crm.record.manage'] });
    await expect(attachCrmDocumentAction(form())).rejects.toThrow('not-found');
    expect(mocks.createCaller).not.toHaveBeenCalled();
  });

  it('attaches an existing document through the authorized tenant caller', async () => {
    await expect(attachCrmDocumentAction(form())).rejects.toThrow(`redirect:/app/hotel-demo/crm/accounts/${targetId}#crm-documents`);
    expect(mocks.attach).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', targetType: 'account', targetId, documentId });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/app/hotel-demo/crm/accounts/${targetId}`);
  });

  it.each([['deal', 'deals'], ['task', 'tasks']] as const)('routes a %s document link back to its CRM record', async (targetType, section) => {
    const data = form();
    data.set('targetType', targetType);
    await expect(attachCrmDocumentAction(data)).rejects.toThrow(`redirect:/app/hotel-demo/crm/${section}/${targetId}#crm-documents`);
    expect(mocks.attach).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', targetType, targetId, documentId });
  });

  it('detaches a link while leaving the document itself untouched', async () => {
    await expect(detachCrmDocumentAction(form())).rejects.toThrow(`redirect:/app/hotel-demo/crm/accounts/${targetId}#crm-documents`);
    expect(mocks.detach).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', id: linkId });
    expect(mocks.attach).not.toHaveBeenCalled();
  });

  it('rejects malformed document ids before mutation', async () => {
    const data = form();
    data.set('documentId', 'invalid');
    await expect(attachCrmDocumentAction(data)).rejects.toThrow(`redirect:/app/hotel-demo/crm/accounts/${targetId}?documentError=invalid#crm-documents`);
    expect(mocks.attach).not.toHaveBeenCalled();
  });

  it('does not expose internal errors or another tenant document details', async () => {
    mocks.attach.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND', message: 'sensitive record identifier' }));
    await expect(attachCrmDocumentAction(form())).rejects.toThrow(`redirect:/app/hotel-demo/crm/accounts/${targetId}?documentError=save_failed#crm-documents`);
  });
});
