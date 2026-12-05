import { describe, expect, it } from 'vitest';
import { CRM_DEAL_STAGES } from '@hub/db';
import { DEAL_STAGES } from '../../lib/crm/schemas.js';
import { crmRouter } from './crm.js';
import type { TrpcContext } from '../context.js';

const SLUG = 'novatech-msp';
const ID = '00000000-0000-4000-8000-000000000000';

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
      c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ID, currency: 'CHF' }),
    ).rejects.toMatchObject(forbidden);
    await expect(c.updateDeal({ tenantSlug: SLUG, id: ID, stage: 'won' })).rejects.toMatchObject(forbidden);
  });

  it('rejects invalid input with BAD_REQUEST before touching the DB', async () => {
    const c = caller(['crm.record.view', 'crm.record.manage']);
    await expect(c.listDeals({ tenantSlug: SLUG, stage: 'bogus' as never })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      c.createDeal({ tenantSlug: SLUG, title: 'D', accountId: ID, currency: 'CHF', amount: '-1' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      c.createContact({ tenantSlug: SLUG, firstName: 'A', lastName: 'B', email: 'bad' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

// Pending: cross-tenant / same-transaction audit tests need a live database (DATABASE_URL).
describe.skip('crm repositories — DB integration (PENDING: requires DATABASE_URL)', () => {
  it.todo('tenant B cannot read/update rows of tenant A through the repositories');
  it.todo('contact/deal referencing an account/contact of another tenant -> NOT_FOUND');
  it.todo('create/update write their audit_log row in the same transaction (rollback together)');
});
