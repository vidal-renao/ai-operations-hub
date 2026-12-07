import { describe, expect, it } from 'vitest';
import { normalizeAmount, updateCrmAccount, updateCrmContact, updateCrmDeal } from '../queries/crm.js';

const TENANT = '00000000-0000-4000-8000-0000000000aa';
const ID = '00000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-01-01T00:00:00Z');

/**
 * Minimal drizzle stand-in (no database): records the row-lock mode requested on the
 * "before" SELECT. A select chain without `.for()` yields a TypeError, so a plain
 * (unlocked) SELECT fails the test.
 */
function fakeDb(row: object): { db: never; locks: string[] } {
  const locks: string[] = [];
  const db = {
    select: () => ({
      from: () => ({
        where: () => ({
          for: (mode: string) => {
            locks.push(mode);
            return Promise.resolve([row]);
          },
        }),
      }),
    }),
  };
  return { db: db as never, locks };
}

describe('crm update repositories lock the "before" row (FOR UPDATE)', () => {
  it('updateCrmAccount', async () => {
    const row = { id: ID, tenantId: TENANT, name: 'A', industry: null, website: null, phone: null, notes: null, createdAt: NOW, updatedAt: NOW };
    const { db, locks } = fakeDb(row);
    const res = await updateCrmAccount(db, TENANT, ID, {});
    expect(locks).toEqual(['update']);
    expect(res?.before.id).toBe(ID);
  });

  it('updateCrmContact', async () => {
    const row = { id: ID, tenantId: TENANT, firstName: 'A', lastName: 'B', email: null, phone: null, jobTitle: null, accountId: null, createdAt: NOW, updatedAt: NOW };
    const { db, locks } = fakeDb(row);
    const res = await updateCrmContact(db, TENANT, ID, {});
    expect(locks).toEqual(['update']);
    expect(res?.before.id).toBe(ID);
  });

  it('updateCrmDeal', async () => {
    const row = { id: ID, tenantId: TENANT, title: 'D', accountId: ID, contactId: null, stage: 'lead', amount: '0.00', currency: 'CHF', expectedCloseDate: null, createdAt: NOW, updatedAt: NOW };
    const { db, locks } = fakeDb(row);
    const res = await updateCrmDeal(db, TENANT, ID, {});
    expect(locks).toEqual(['update']);
    expect(res?.before.id).toBe(ID);
  });
});

describe('normalizeAmount agrees with the canonical Amount form', () => {
  it.each([
    ['0', '0.00'], ['0.5', '0.50'], ['12.30', '12.30'], ['12', '12.00'], ['999999999999.99', '999999999999.99'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeAmount(input)).toBe(expected);
  });

  it('strips leading zeros defensively', () => {
    expect(normalizeAmount('007')).toBe('7.00');
    expect(normalizeAmount('000.5')).toBe('0.50');
  });
});
