import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CRM_DEAL_STAGES, CrmReferenceNotFoundError, audit, getOrganizationBySlug, withTenant,
  createCrmAccount, updateCrmAccount, createCrmContact, updateCrmContact, createCrmDeal, updateCrmDeal,
} from '@hub/db';
import type { CrmAccount, CrmContact, CrmDeal, HubDb } from '@hub/db';

// No database: every I/O entry point of @hub/db is mocked; the audit builders stay real.
vi.mock('@hub/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hub/db')>();
  return {
    ...actual,
    withTenant: vi.fn(),
    getOrganizationBySlug: vi.fn(),
    audit: vi.fn(),
    createCrmAccount: vi.fn(), updateCrmAccount: vi.fn(),
    createCrmContact: vi.fn(), updateCrmContact: vi.fn(),
    createCrmDeal: vi.fn(), updateCrmDeal: vi.fn(),
  };
});
import { DEAL_STAGES } from '../../lib/crm/schemas.js';
import { crmRouter } from './crm.js';
import type { TrpcContext } from '../context.js';

const SLUG = 'novatech-msp';
const ID = '00000000-0000-4000-8000-000000000000';
const TENANT = '00000000-0000-4000-8000-0000000000aa';
const ACC_ID = '00000000-0000-4000-8000-0000000000a1';
const CON_ID = '00000000-0000-4000-8000-0000000000c1';
const NOW = new Date('2026-01-01T00:00:00Z');
const MANAGER = ['crm.record.view', 'crm.record.manage'];

function caller(permissions: string[]): ReturnType<typeof crmRouter.createCaller> {
  const ctx: TrpcContext = { tenantSlug: SLUG, userPermissions: permissions, actorId: 'test-user' };
  return crmRouter.createCaller(ctx);
}

describe('crm schemas stay aligned with the DB enum', () => {
  it('DEAL_STAGES equals CRM_DEAL_STAGES', () => {
    expect([...DEAL_STAGES]).toEqual([...CRM_DEAL_STAGES]);
  });
});

describe('crm router — permission gates (FR-CRM-11)', () => {
  it('rejects every read without crm.record.view', async () => {
    const c = caller([]);
    const forbidden = { code: 'FORBIDDEN', message: 'Missing permission: crm.record.view' };
    await expect(c.listAccounts({ tenantSlug: SLUG })).rejects.toMatchObject(forbidden);
    await expect(c.getAccount({ tenantSlug: SLUG, id: ID })).rejects.toMatchObject(forbidden);
    await expect(c.listContacts({ tenantSlug: SLUG })).rejects.toMatchObject(forbidden);
    await expect(c.getContact({ tenantSlug: SLUG, id: ID })).rejects.toMatchObject(forbidden);
    await expect(c.listDeals({ tenantSlug: SLUG })).rejects.toMatchObject(forbidden);
    await expect(c.getDeal({ tenantSlug: SLUG, id: ID })).rejects.toMatchObject(forbidden);
  });

  it('rejects every write with view only (crm.record.manage required)', async () => {
    const c = caller(['crm.record.view']);
    const forbidden = { code: 'FORBIDDEN', message: 'Missing permission: crm.record.manage' };
    await expect(c.createAccount({ tenantSlug: SLUG, name: 'A' })).rejects.toMatchObject(forbidden);
    await expect(c.updateAccount({ tenantSlug: SLUG, id: ID, name: 'B' })).rejects.toMatchObject(forbidden);
    await expect(c.createContact({ tenantSlug: SLUG, firstName: 'A', lastName: 'B' })).rejects.toMatchObject(forbidden);
    await expect(c.updateContact({ tenantSlug: SLUG, id: ID, firstName: 'C' })).rejects.toMatchObject(forbidden);
    await expect(
      c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ID, stage: 'lead', amount: '0', currency: 'CHF' }),
    ).rejects.toMatchObject(forbidden);
    await expect(c.updateDeal({ tenantSlug: SLUG, id: ID, stage: 'won' })).rejects.toMatchObject(forbidden);
  });

  it('rejects invalid input with BAD_REQUEST before touching the DB', async () => {
    const c = caller(['crm.record.view', 'crm.record.manage']);
    await expect(c.listDeals({ tenantSlug: SLUG, stage: 'bogus' as never })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ID, stage: 'lead', currency: 'CHF', amount: '-1' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      c.createContact({ tenantSlug: SLUG, firstName: 'A', lastName: 'B', email: 'bad' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('rejects a deal without explicit stage or amount (OQ-004: nothing inferred)', async () => {
    const c = caller(['crm.record.view', 'crm.record.manage']);
    await expect(
      c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ID, amount: '0', currency: 'CHF' } as never),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ID, stage: 'lead', currency: 'CHF' } as never),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

const ACCOUNT: CrmAccount = {
  id: ACC_ID, tenantId: TENANT, name: 'Acme', industry: null, website: null, email: null, phone: null, notes: null,
  createdAt: NOW, updatedAt: NOW,
};
const CONTACT: CrmContact = {
  id: CON_ID, tenantId: TENANT, firstName: 'Ada', lastName: 'Lovelace', name: 'Ada Lovelace', email: 'ada@example.com',
  phone: '+41 79 000 00 00', jobTitle: 'CTO', notes: null, accountId: null, createdAt: NOW, updatedAt: NOW,
};
const DEAL: CrmDeal = {
  id: ID, tenantId: TENANT, title: 'Deal', notes: null, accountId: ACC_ID, contactId: null, stage: 'lead',
  amount: '10.00', currency: 'CHF', expectedCloseDate: null, createdAt: NOW, updatedAt: NOW,
};
const PII = ['Ada', 'Lovelace', 'ada@example.com', '+41 79 000 00 00', 'Augusta', 'Byron', 'aug@example.com', '+41 79 111 11 11'];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getOrganizationBySlug).mockResolvedValue({ id: TENANT } as Awaited<ReturnType<typeof getOrganizationBySlug>>);
  vi.mocked(withTenant).mockImplementation((_tenantId, fn) => fn({} as HubDb));
  vi.mocked(audit).mockResolvedValue(undefined);
});

function auditCall(): { action: string; entityType: string; entityId: string; tenantId: string; actorId: string; payload: unknown } {
  expect(audit).toHaveBeenCalledTimes(1);
  const entry = vi.mocked(audit).mock.calls[0]?.[1];
  if (!entry) throw new Error('audit not called');
  return entry as ReturnType<typeof auditCall>;
}

describe('crm router — audit on every mutation (FR-CRM-09)', () => {
  it('createAccount -> crm.account.create / crm_account', async () => {
    vi.mocked(createCrmAccount).mockResolvedValue(ACCOUNT);
    await caller(MANAGER).createAccount({ tenantSlug: SLUG, name: 'Acme' });
    expect(auditCall()).toMatchObject({
      action: 'crm.account.create', entityType: 'crm_account', entityId: ACC_ID, tenantId: TENANT, actorId: 'test-user',
      payload: { name: 'Acme' },
    });
  });

  it('updateAccount -> crm.account.update / crm_account with { from, to }', async () => {
    vi.mocked(updateCrmAccount).mockResolvedValue({ before: ACCOUNT, after: { ...ACCOUNT, name: 'Acme AG' } });
    await caller(MANAGER).updateAccount({ tenantSlug: SLUG, id: ACC_ID, name: 'Acme AG' });
    expect(auditCall()).toMatchObject({
      action: 'crm.account.update', entityType: 'crm_account', entityId: ACC_ID,
      payload: { name: { from: 'Acme', to: 'Acme AG' } },
    });
  });

  it('createContact -> crm.contact.create / crm_contact, PII redacted and absent', async () => {
    vi.mocked(createCrmContact).mockResolvedValue(CONTACT);
    await caller(MANAGER).createContact({ tenantSlug: SLUG, firstName: 'Ada', lastName: 'Lovelace' });
    const entry = auditCall();
    expect(entry).toMatchObject({ action: 'crm.contact.create', entityType: 'crm_contact', entityId: CON_ID });
    expect(entry.payload).toMatchObject({
      first_name: '[redacted]', last_name: '[redacted]', email: '[redacted]', phone: '[redacted]', job_title: 'CTO',
    });
    const json = JSON.stringify(entry.payload);
    for (const v of PII) expect(json).not.toContain(v);
  });

  it('updateContact -> crm.contact.update / crm_contact, PII from/to redacted and absent', async () => {
    const after: CrmContact = {
      ...CONTACT, firstName: 'Augusta', lastName: 'Byron', email: 'aug@example.com', phone: '+41 79 111 11 11',
    };
    vi.mocked(updateCrmContact).mockResolvedValue({ before: CONTACT, after });
    await caller(MANAGER).updateContact({ tenantSlug: SLUG, id: CON_ID, firstName: 'Augusta' });
    const entry = auditCall();
    expect(entry).toMatchObject({ action: 'crm.contact.update', entityType: 'crm_contact', entityId: CON_ID });
    const red = { from: '[redacted]', to: '[redacted]' };
    expect(entry.payload).toEqual({ first_name: red, last_name: red, email: red, phone: red });
    const json = JSON.stringify(entry.payload);
    for (const v of PII) expect(json).not.toContain(v);
  });

  it('createDeal -> crm.deal.create / crm_deal', async () => {
    vi.mocked(createCrmDeal).mockResolvedValue(DEAL);
    await caller(MANAGER).createDeal({ tenantSlug: SLUG, title: 'Deal', accountId: ACC_ID, stage: 'lead', amount: '0', currency: 'CHF' });
    expect(auditCall()).toMatchObject({
      action: 'crm.deal.create', entityType: 'crm_deal', entityId: ID, payload: { title: 'Deal', stage: 'lead' },
    });
  });

  it('updateDeal -> crm.deal.update / crm_deal; no audit row when nothing changed', async () => {
    vi.mocked(updateCrmDeal).mockResolvedValue({ before: DEAL, after: { ...DEAL, stage: 'won' } });
    await caller(MANAGER).updateDeal({ tenantSlug: SLUG, id: ID, stage: 'won' });
    expect(auditCall()).toMatchObject({
      action: 'crm.deal.update', entityType: 'crm_deal', entityId: ID, payload: { stage: { from: 'lead', to: 'won' } },
    });
    vi.mocked(audit).mockClear();
    vi.mocked(updateCrmDeal).mockResolvedValue({ before: DEAL, after: DEAL });
    await caller(MANAGER).updateDeal({ tenantSlug: SLUG, id: ID, stage: 'lead' });
    expect(audit).not.toHaveBeenCalled();
  });

  it('audit failure propagates: the mutation rejects (so the transaction rolls back)', async () => {
    const c = caller(MANAGER);
    vi.mocked(audit).mockRejectedValue(new Error('audit down'));
    vi.mocked(createCrmAccount).mockResolvedValue(ACCOUNT);
    vi.mocked(updateCrmAccount).mockResolvedValue({ before: ACCOUNT, after: { ...ACCOUNT, name: 'X' } });
    vi.mocked(createCrmContact).mockResolvedValue(CONTACT);
    vi.mocked(updateCrmContact).mockResolvedValue({ before: CONTACT, after: { ...CONTACT, jobTitle: 'CEO' } });
    vi.mocked(createCrmDeal).mockResolvedValue(DEAL);
    vi.mocked(updateCrmDeal).mockResolvedValue({ before: DEAL, after: { ...DEAL, stage: 'won' } });
    await expect(c.createAccount({ tenantSlug: SLUG, name: 'A' })).rejects.toThrow('audit down');
    await expect(c.updateAccount({ tenantSlug: SLUG, id: ACC_ID, name: 'X' })).rejects.toThrow('audit down');
    await expect(c.createContact({ tenantSlug: SLUG, firstName: 'A', lastName: 'B' })).rejects.toThrow('audit down');
    await expect(c.updateContact({ tenantSlug: SLUG, id: CON_ID, jobTitle: 'CEO' })).rejects.toThrow('audit down');
    await expect(
      c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ACC_ID, stage: 'lead', amount: '0', currency: 'CHF' }),
    ).rejects.toThrow('audit down');
    await expect(c.updateDeal({ tenantSlug: SLUG, id: ID, stage: 'won' })).rejects.toThrow('audit down');
  });
});

describe('crm router — reference errors (FR-CRM-03 AC2: validation error, not NOT_FOUND)', () => {
  it('invalid accountId reference -> BAD_REQUEST with cause { field: accountId }', async () => {
    const c = caller(MANAGER);
    const err = new CrmReferenceNotFoundError('account');
    vi.mocked(createCrmContact).mockRejectedValue(err);
    vi.mocked(updateCrmContact).mockRejectedValue(err);
    vi.mocked(createCrmDeal).mockRejectedValue(err);
    vi.mocked(updateCrmDeal).mockRejectedValue(err);
    const expected = { code: 'BAD_REQUEST', cause: { field: 'accountId' } };
    await expect(c.createContact({ tenantSlug: SLUG, firstName: 'A', lastName: 'B', accountId: ACC_ID })).rejects.toMatchObject(expected);
    await expect(c.updateContact({ tenantSlug: SLUG, id: CON_ID, accountId: ACC_ID })).rejects.toMatchObject(expected);
    await expect(c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ACC_ID, stage: 'lead', amount: '0', currency: 'CHF' })).rejects.toMatchObject(expected);
    await expect(c.updateDeal({ tenantSlug: SLUG, id: ID, accountId: ACC_ID })).rejects.toMatchObject(expected);
  });

  it('invalid contactId reference -> BAD_REQUEST with cause { field: contactId }', async () => {
    const c = caller(MANAGER);
    const err = new CrmReferenceNotFoundError('contact');
    vi.mocked(createCrmDeal).mockRejectedValue(err);
    vi.mocked(updateCrmDeal).mockRejectedValue(err);
    const expected = { code: 'BAD_REQUEST', cause: { field: 'contactId' } };
    await expect(
      c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ACC_ID, contactId: CON_ID, stage: 'lead', amount: '0', currency: 'CHF' }),
    ).rejects.toMatchObject(expected);
    await expect(c.updateDeal({ tenantSlug: SLUG, id: ID, contactId: CON_ID })).rejects.toMatchObject(expected);
  });

  it('NOT_FOUND stays for the target record itself', async () => {
    const c = caller(MANAGER);
    vi.mocked(updateCrmAccount).mockResolvedValue(null);
    vi.mocked(updateCrmContact).mockResolvedValue(null);
    vi.mocked(updateCrmDeal).mockResolvedValue(null);
    await expect(c.updateAccount({ tenantSlug: SLUG, id: ACC_ID, name: 'X' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(c.updateContact({ tenantSlug: SLUG, id: CON_ID, jobTitle: 'X' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(c.updateDeal({ tenantSlug: SLUG, id: ID, stage: 'won' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('unknown tenant: NOT_FOUND with a generic message that does not echo the slug', async () => {
    vi.mocked(getOrganizationBySlug).mockResolvedValue(null);
    const err = await caller(MANAGER).listAccounts({ tenantSlug: SLUG }).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'NOT_FOUND' });
    expect((err as Error).message).not.toContain(SLUG);
  });
});

