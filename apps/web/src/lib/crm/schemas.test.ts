import { describe, expect, it } from 'vitest';
import {
  CreateContactInput, CreateDealInput, CreateAccountInput, UpdateDealInput, ListDealsInput,
  UpdateAccountInput, UpdateContactInput, ListAccountsInput, ListContactsInput,
} from './schemas.js';

const T = { tenantSlug: 'novatech-msp' };
const UUID = '00000000-0000-4000-8000-000000000001';

describe('CRM Zod schemas', () => {
  const deal = { ...T, title: 'Deal', accountId: UUID, stage: 'lead', currency: 'chf', amount: '100.50' };

  it('accepts a valid deal and normalizes currency to upper case', () => {
    const r = CreateDealInput.parse(deal);
    expect(r.currency).toBe('CHF');
  });

  it('requires an explicit stage and amount on creation (no inferred commercial values)', () => {
    const { stage: _stage, ...noStage } = deal;
    const { amount: _amount, ...noAmount } = deal;
    expect(CreateDealInput.safeParse(noStage).success).toBe(false);
    expect(CreateDealInput.safeParse(noAmount).success).toBe(false);
    expect(CreateDealInput.safeParse({ ...deal, amount: '0' }).success).toBe(true);
  });

  it('rejects an invalid stage', () => {
    expect(CreateDealInput.safeParse({ ...deal, stage: 'closed' }).success).toBe(false);
    expect(UpdateDealInput.safeParse({ ...T, id: UUID, stage: 'x' }).success).toBe(false);
    expect(ListDealsInput.safeParse({ ...T, stage: 'x' }).success).toBe(false);
  });

  it.each(['1000000000000.00', '-1', '1.234', '1e5', 'NaN', ''])('rejects amount %s', (amount) => {
    expect(CreateDealInput.safeParse({ ...deal, amount }).success).toBe(false);
  });

  it.each(['007', '00', '00.50', '01.5'])('rejects non-canonical amount %s (leading zeros)', (amount) => {
    expect(CreateDealInput.safeParse({ ...deal, amount }).success).toBe(false);
    expect(UpdateDealInput.safeParse({ ...T, id: UUID, amount }).success).toBe(false);
  });

  it.each(['0', '0.5', '12.30', '0.00', '999999999999.99'])('accepts canonical amount %s', (amount) => {
    expect(CreateDealInput.safeParse({ ...deal, amount }).success).toBe(true);
  });

  it.each(['0', '0.00', '999999999999.99'])('accepts boundary amount %s', (amount) => {
    expect(CreateDealInput.safeParse({ ...deal, amount }).success).toBe(true);
  });

  it('rejects bad currency', () => {
    expect(CreateDealInput.safeParse({ ...deal, currency: 'EURO' }).success).toBe(false);
  });

  it('rejects a bad email and accepts a valid one', () => {
    const c = { ...T, firstName: 'A', lastName: 'B' };
    expect(CreateContactInput.safeParse({ ...c, email: 'not-an-email' }).success).toBe(false);
    expect(CreateContactInput.safeParse({ ...c, email: 'a@b.ch' }).success).toBe(true);
  });

  it('trims names and enforces required/length limits', () => {
    const c = { ...T, firstName: '  A  ', lastName: 'B' };
    expect(CreateContactInput.parse(c).firstName).toBe('A');
    expect(CreateContactInput.safeParse({ ...c, firstName: '   ' }).success).toBe(false);
    expect(CreateContactInput.safeParse({ ...c, firstName: 'x'.repeat(121) }).success).toBe(false);
    expect(CreateContactInput.safeParse({ ...c, phone: 'x'.repeat(41) }).success).toBe(false);
  });

  it('account website must be http(s)', () => {
    expect(CreateAccountInput.safeParse({ ...T, name: 'A', website: 'ftp://x.ch' }).success).toBe(false);
    expect(CreateAccountInput.safeParse({ ...T, name: 'A', website: 'javascript:alert(1)' }).success).toBe(false);
    expect(CreateAccountInput.safeParse({ ...T, name: 'A', website: 'https://x.ch' }).success).toBe(true);
  });

  it('caps page at 10000 on every list input', () => {
    for (const schema of [ListAccountsInput, ListContactsInput, ListDealsInput]) {
      expect(schema.safeParse({ ...T, page: 10_000 }).success).toBe(true);
      expect(schema.safeParse({ ...T, page: 10_001 }).success).toBe(false);
    }
  });

  it('optional text fields: empty or whitespace-only becomes null; real text is trimmed', () => {
    const c = { ...T, firstName: 'A', lastName: 'B' };
    const created = CreateContactInput.parse({ ...c, phone: '   ', jobTitle: '' });
    expect(created.phone).toBeNull();
    expect(created.jobTitle).toBeNull();
    expect(CreateContactInput.parse({ ...c, phone: ' 123 ' }).phone).toBe('123');
    expect(CreateContactInput.parse(c).phone).toBeUndefined();
    const acc = CreateAccountInput.parse({ ...T, name: 'A', industry: ' ', notes: '\n\t ' });
    expect(acc.industry).toBeNull();
    expect(acc.notes).toBeNull();
    expect(UpdateAccountInput.parse({ ...T, id: UUID, phone: '' }).phone).toBeNull();
    expect(UpdateContactInput.parse({ ...T, id: UUID, jobTitle: '  ' }).jobTitle).toBeNull();
    expect(CreateContactInput.safeParse({ ...c, phone: 'x'.repeat(41) }).success).toBe(false);
  });
});
