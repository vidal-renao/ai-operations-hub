import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRPCError } from '@trpc/server';
import DealsPage from './deals/page';
import TasksPage from './tasks/page';
import DealDetailPage from './deals/[id]/page';
import TaskDetailPage from './tasks/[id]/page';
import NewDealPage from './deals/new/page';
import NewTaskPage from './tasks/new/page';
import { saveDealAction, saveTaskAction } from './work-actions';

const mocks = vi.hoisted(() => ({
  requireTenantAccess: vi.fn(), createCaller: vi.fn(),
  listDeals: vi.fn(), getDeal: vi.fn(), createDeal: vi.fn(), updateDeal: vi.fn(), dealOptions: vi.fn(),
  listTasks: vi.fn(), getTask: vi.fn(), createTask: vi.fn(), updateTask: vi.fn(),
  accountOptions: vi.fn(), contactOptions: vi.fn(), getAccount: vi.fn(), getContact: vi.fn(), revalidatePath: vi.fn(),
  getCrmActivity: vi.fn(),
  getCrmDocuments: vi.fn(),
}));
vi.mock('../authorize', () => ({ requireTenantAccess: mocks.requireTenantAccess }));
vi.mock('@/server/routers/crm', () => ({ crmRouter: { createCaller: mocks.createCaller } }));
vi.mock('./activity-data', () => ({ getCrmActivity: mocks.getCrmActivity }));
vi.mock('./document-data', () => ({ getCrmDocuments: mocks.getCrmDocuments }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  notFound: () => { throw new Error('not-found'); },
}));
vi.mock('@/lib/i18n', () => ({ getTranslations: async () => (key: string) => key }));

const id = '11111111-1111-4111-8111-111111111111';
const relatedId = '22222222-2222-4222-8222-222222222222';
const session = { actorId: 'actor-id', tenantId: 'tenant-id', tenantSlug: 'hotel-demo', permissions: ['crm.record.manage'] };
const deal = { id, title: 'Support agreement', notes: 'Call customer', accountId: null, contactId: null };
const task = { id, title: 'Renewal call', notes: null, dueAt: '2026-12-01T09:00:00.000Z', completed: false, dealId: null };
const params = () => Promise.resolve({ tenantSlug: 'hotel-demo' });
const detailParams = () => Promise.resolve({ tenantSlug: 'hotel-demo', id });
const caller = {
  accounts: { options: mocks.accountOptions, get: mocks.getAccount },
  contacts: { options: mocks.contactOptions, get: mocks.getContact },
  deals: { list: mocks.listDeals, get: mocks.getDeal, create: mocks.createDeal, update: mocks.updateDeal, options: mocks.dealOptions },
  tasks: { list: mocks.listTasks, get: mocks.getTask, create: mocks.createTask, update: mocks.updateTask },
};

function form(kind: 'deals' | 'tasks'): FormData {
  const data = new FormData();
  const fields = kind === 'deals'
    ? { accountId: '', contactId: '' }
    : { dueAt: '', dealId: '' };
  Object.entries({ tenantSlug: 'hotel-demo', id: '', title: 'Follow up', notes: '', ...fields })
    .forEach(([key, value]) => data.set(key, value));
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('React', React);
  mocks.requireTenantAccess.mockResolvedValue(session);
  mocks.createCaller.mockReturnValue(caller);
  mocks.listDeals.mockResolvedValue([]);
  mocks.listTasks.mockResolvedValue([]);
  mocks.getDeal.mockResolvedValue(deal);
  mocks.getTask.mockResolvedValue(task);
  mocks.createDeal.mockResolvedValue(deal);
  mocks.updateDeal.mockResolvedValue(deal);
  mocks.createTask.mockResolvedValue(task);
  mocks.updateTask.mockResolvedValue(task);
  mocks.accountOptions.mockResolvedValue([]);
  mocks.contactOptions.mockResolvedValue([]);
  mocks.dealOptions.mockResolvedValue([]);
  mocks.getCrmActivity.mockResolvedValue({ page: 0, entries: [], hasNext: false });
  mocks.getCrmDocuments.mockResolvedValue(null);
});
afterEach(() => vi.unstubAllGlobals());

describe('opportunity and task SSR permissions', () => {
  it.each([NewDealPage, NewTaskPage])('checks manage access before loading form relations', async (Page) => {
    mocks.requireTenantAccess.mockRejectedValue(new Error('not-found'));
    await expect(Page({ params: params(), searchParams: Promise.resolve({}) })).rejects.toThrow('not-found');
    expect(mocks.requireTenantAccess).toHaveBeenCalledWith('hotel-demo', 'crm.record.manage');
    expect(mocks.accountOptions).not.toHaveBeenCalled();
    expect(mocks.contactOptions).not.toHaveBeenCalled();
    expect(mocks.dealOptions).not.toHaveBeenCalled();
  });

  it('shows an opportunity without an editing form to a read-only user', async () => {
    mocks.requireTenantAccess.mockResolvedValue({ ...session, permissions: ['crm.record.view'] });
    const page = await DealDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Support agreement');
    expect(html).toContain('Call customer');
    expect(html).not.toContain('<form');
    expect(mocks.accountOptions).not.toHaveBeenCalled();
  });

  it('shows the task reminder as an ISO instant with an explicit UTC fallback for read-only users', async () => {
    mocks.requireTenantAccess.mockResolvedValue({ ...session, permissions: ['crm.record.view'] });
    const page = await TaskDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Renewal call');
    expect(html).toContain('dateTime="2026-12-01T09:00:00.000Z"');
    expect(html).toContain('UTC');
    expect(html).not.toContain('<form');
    expect(mocks.dealOptions).not.toHaveBeenCalled();
  });

  it('loads activity only after the opportunity has passed tenant record lookup', async () => {
    await DealDetailPage({ params: detailParams(), searchParams: Promise.resolve({ activityPage: '1' }) });
    expect(mocks.getCrmActivity).toHaveBeenCalledWith(session, 'crm_deal', id, '1');
    mocks.getCrmActivity.mockClear();
    mocks.getDeal.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(DealDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) })).rejects.toThrow('not-found');
    expect(mocks.getCrmActivity).not.toHaveBeenCalled();
  });

  it('loads document links for a task only after tenant record lookup', async () => {
    await TaskDetailPage({ params: detailParams(), searchParams: Promise.resolve({ documentQuery: 'scope' }) });
    expect(mocks.getCrmDocuments).toHaveBeenCalledWith(session, 'task', id, { documentQuery: 'scope' });
    mocks.getCrmDocuments.mockClear();
    mocks.getTask.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(TaskDetailPage({ params: detailParams(), searchParams: Promise.resolve({}) })).rejects.toThrow('not-found');
    expect(mocks.getCrmDocuments).not.toHaveBeenCalled();
  });

  it('does not add pipeline or amount fields to the opportunity form', async () => {
    const page = await NewDealPage({ params: params(), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('name="title"');
    expect(html).toContain('name="accountId"');
    expect(html).toContain('name="contactId"');
    expect(html).not.toContain('name="stage"');
    expect(html).not.toContain('name="amount"');
  });

  it.each([DealDetailPage, TaskDetailPage])('hides records outside the available tenant scope', async (Page) => {
    mocks.getDeal.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    mocks.getTask.mockRejectedValue(new TRPCError({ code: 'NOT_FOUND' }));
    await expect(Page({ params: detailParams(), searchParams: Promise.resolve({}) })).rejects.toThrow('not-found');
  });
});

describe('opportunity and task search and pagination', () => {
  it('preserves the pending filter while paging tasks', async () => {
    mocks.listTasks.mockResolvedValue(Array.from({ length: 21 }, (_, index) => ({ ...task, id: `id-${index}`, title: `Task ${index}` })));
    const page = await TasksPage({ params: params(), searchParams: Promise.resolve({ status: 'pending', q: 'renewal', page: '1' }) });
    expect(mocks.listTasks).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', query: 'renewal', completed: false, limit: 21, offset: 20 });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('q=renewal&amp;page=2&amp;status=pending');
    expect(html).toContain('Task 19');
    expect(html).not.toContain('Task 20');
  });

  it.each([['pending', 'completed'], 'other'])('rejects an invalid task status filter', async (status) => {
    await expect(TasksPage({ params: params(), searchParams: Promise.resolve({ status }) })).rejects.toThrow('not-found');
    expect(mocks.listTasks).not.toHaveBeenCalled();
  });

  it.each([DealsPage, TasksPage])('rejects repeated search parameters before querying records', async (Page) => {
    await expect(Page({ params: params(), searchParams: Promise.resolve({ q: ['first', 'second'] }) })).rejects.toThrow('not-found');
    expect(mocks.listDeals).not.toHaveBeenCalled();
    expect(mocks.listTasks).not.toHaveBeenCalled();
  });
});

describe('opportunity and task server actions', () => {
  it('creates an opportunity with optional links and no invented stage', async () => {
    const data = form('deals');
    data.set('accountId', relatedId);
    await expect(saveDealAction(data)).rejects.toThrow(`redirect:/app/hotel-demo/crm/deals/${id}`);
    expect(mocks.createDeal).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', title: 'Follow up', notes: null, accountId: relatedId, contactId: null });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/app/hotel-demo/crm/deals');
  });

  it('preserves the reminder instant and completion state on task updates', async () => {
    const data = form('tasks');
    data.set('id', id);
    data.set('dueAt', '2026-12-01T09:00:00.000Z');
    data.set('completed', '1');
    data.set('dealId', relatedId);
    await expect(saveTaskAction(data)).rejects.toThrow(`redirect:/app/hotel-demo/crm/tasks/${id}`);
    expect(mocks.updateTask).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', id, title: 'Follow up', notes: null, dueAt: '2026-12-01T09:00:00.000Z', completed: true, dealId: relatedId });
    expect(mocks.createTask).not.toHaveBeenCalled();
  });

  it('creates tasks without a reminder as pending', async () => {
    await expect(saveTaskAction(form('tasks'))).rejects.toThrow(`redirect:/app/hotel-demo/crm/tasks/${id}`);
    expect(mocks.createTask).toHaveBeenCalledWith({ tenantSlug: 'hotel-demo', title: 'Follow up', notes: null, dueAt: null, completed: false, dealId: null });
  });

  it('rejects a wall-clock value without a time zone instead of interpreting it as server time', async () => {
    const data = form('tasks');
    data.set('dueAt', '2026-12-01T10:00');
    await expect(saveTaskAction(data)).rejects.toThrow('redirect:/app/hotel-demo/crm/tasks/new?error=invalid');
    expect(mocks.createTask).not.toHaveBeenCalled();
  });

  it('checks the tenant guard before creating an opportunity', async () => {
    const data = form('deals');
    data.set('tenantSlug', 'other-tenant');
    mocks.requireTenantAccess.mockRejectedValue(new Error('redirect:/login'));
    await expect(saveDealAction(data)).rejects.toThrow('redirect:/login');
    expect(mocks.createCaller).not.toHaveBeenCalled();
    expect(mocks.createDeal).not.toHaveBeenCalled();
  });

  it('maps invalid associations reported by the API to a validation error', async () => {
    mocks.createDeal.mockRejectedValue(new TRPCError({ code: 'BAD_REQUEST' }));
    await expect(saveDealAction(form('deals'))).rejects.toThrow('redirect:/app/hotel-demo/crm/deals/new?error=invalid');
  });
});
