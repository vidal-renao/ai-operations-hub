import { describe, expect, it } from 'vitest';
import {
  CRM_SEED_BY_SLUG,
  closeDateFromOffset,
  formatCrmSeedError,
  formatCrmSummary,
  missingReferenceMessage,
  validateCrmSeed,
} from '../seed-crm.js';
import type { CrmSeedInput } from '../seed-crm.js';

function valid(): CrmSeedInput {
  return {
    accounts: [{ name: 'Acme Demo AG', industry: 'Test', website: 'https://acme.demo', phone: '+41 00 000 00 00' }],
    contacts: [
      { firstName: 'Anna', lastName: 'Muster', email: 'anna@t.demo', accountName: 'Acme Demo AG' },
      { firstName: 'Ben', lastName: 'Beispiel', email: 'ben@t.demo', accountName: null },
    ],
    deals: [
      {
        title: 'Deal A', accountName: 'Acme Demo AG', contactEmail: 'anna@t.demo',
        stage: 'lead', amount: '1000.00', currency: 'CHF', closeInDays: 30,
      },
    ],
  };
}

describe('validateCrmSeed', () => {
  it('accepts a valid set', () => {
    expect(validateCrmSeed(valid())).toEqual([]);
  });

  it('rejects a stage outside CRM_DEAL_STAGES', () => {
    const s = valid();
    s.deals[0]!.stage = 'closed-ish';
    expect(validateCrmSeed(s).join('\n')).toMatch(/stage/);
  });

  it.each(['0.00', '-5.00', '1000000000000.00', '12.5', 'abc'])('rejects amount %s', (amount) => {
    const s = valid();
    s.deals[0]!.amount = amount;
    expect(validateCrmSeed(s).join('\n')).toMatch(/amount/);
  });

  it('accepts the max amount 999999999999.99', () => {
    const s = valid();
    s.deals[0]!.amount = '999999999999.99';
    expect(validateCrmSeed(s)).toEqual([]);
  });

  it('rejects a deal whose contact is not in the tenant contacts', () => {
    const s = valid();
    s.deals[0]!.contactEmail = 'ghost@t.demo';
    expect(validateCrmSeed(s).join('\n')).toMatch(/contact/);
  });

  it('rejects a deal or contact whose account is not in the tenant accounts', () => {
    const s = valid();
    s.deals[0]!.accountName = 'Nope AG';
    s.contacts[0]!.accountName = 'Nope AG';
    expect(validateCrmSeed(s).filter((e) => /account/.test(e))).toHaveLength(2);
  });

  it('rejects duplicate natural keys and non-CHF/EUR currency and past close dates', () => {
    const s = valid();
    s.accounts.push({ name: 'Acme Demo AG', industry: 'Test', website: 'https://acme.demo', phone: '+41 00 000 00 00' });
    s.deals[0]!.currency = 'USD';
    s.deals[0]!.closeInDays = 0;
    const errors = validateCrmSeed(s).join('\n');
    expect(errors).toMatch(/duplicate/);
    expect(errors).toMatch(/currency/);
    expect(errors).toMatch(/closeInDays/);
  });
});

describe('closeDateFromOffset', () => {
  it('returns an ISO date n days after the reference date', () => {
    expect(closeDateFromOffset(new Date('2026-12-06T10:00:00Z'), 30)).toBe('2027-01-05');
  });
});

describe('demo data', () => {
  const entries = Object.entries(CRM_SEED_BY_SLUG);

  it('covers the three CRM tenants', () => {
    expect(Object.keys(CRM_SEED_BY_SLUG).sort()).toEqual(
      ['grand-vista-hotel', 'lex-partners-legal', 'novatech-msp'],
    );
  });

  it.each(entries)('%s passes validation with 3/4/4 rows and the required shape', (_slug, set) => {
    expect(validateCrmSeed(set)).toEqual([]);
    expect(set.accounts).toHaveLength(3);
    expect(set.contacts).toHaveLength(4);
    expect(set.deals).toHaveLength(4);
    expect(set.contacts.some((c) => c.accountName === null)).toBe(true);
    expect(set.contacts.some((c) => c.accountName !== null)).toBe(true);
    expect(set.deals.map((d) => d.stage)).toEqual(['lead', 'qualified', 'proposal', 'won']);
    expect(set.deals.some((d) => d.contactEmail !== null)).toBe(true);
    for (const c of set.contacts) expect(c.email.endsWith('.demo')).toBe(true);
  });
});

describe('formatCrmSeedError', () => {
  it('adds slug, entity and natural key to an Error message', () => {
    expect(formatCrmSeedError('novatech-msp', 'deal', 'Deal A', new Error('boom'))).toBe(
      'CRM seed failed for novatech-msp (deal "Deal A"): boom',
    );
  });

  it('accepts non-Error causes', () => {
    expect(formatCrmSeedError('s', 'account', 'Acme', 'plain')).toBe(
      'CRM seed failed for s (account "Acme"): plain',
    );
  });
});

describe('missingReferenceMessage', () => {
  it('names the slug, the missing reference and the dependent deal', () => {
    expect(missingReferenceMessage('s', 'account', 'Acme Demo AG', 'deal', 'Deal A')).toBe(
      'CRM seed s: account "Acme Demo AG" not found for deal "Deal A"',
    );
  });

  it('works for contacts referenced by deals', () => {
    expect(missingReferenceMessage('s', 'contact', 'a@t.demo', 'deal', 'Deal A')).toBe(
      'CRM seed s: contact "a@t.demo" not found for deal "Deal A"',
    );
  });
});

describe('formatCrmSummary', () => {
  it('reports inserted and already-present counts from the existence check', () => {
    const line = formatCrmSummary('Tenant X', {
      accounts: { inserted: 1, present: 2, total: 3 },
      contacts: { inserted: 4, present: 0, total: 4 },
      deals: { inserted: 0, present: 4, total: 4 },
    });
    expect(line).toBe(
      'CRM Tenant X: inserted 1/3 accounts, 4/4 contacts, 0/4 deals ' +
        '(already present: 2 accounts, 0 contacts, 4 deals)',
    );
  });
});
