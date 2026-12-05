import { describe, it, expect } from 'vitest';
import { accountPayload, contactPayload, dealPayload } from './form-payload.js';

const SLUG = 'novatech-msp';
const ACC = '00000000-0000-4000-8000-0000000000a1';
const CON = '00000000-0000-4000-8000-0000000000c1';
const ID = '00000000-0000-4000-8000-0000000000d1';

describe('accountPayload', () => {
  const base = { name: ' Acme ', industry: '', website: '', phone: ' ', notes: '' };

  it('trims, collapses empty optionals to null and targets create', () => {
    const r = accountPayload(base, SLUG);
    expect(r).toEqual({
      ok: true,
      data: { tenantSlug: SLUG, name: 'Acme', industry: null, website: null, phone: null, notes: null },
    });
  });

  it('adds the id for edit', () => {
    const r = accountPayload(base, SLUG, ID);
    expect(r.ok && r.data).toMatchObject({ id: ID, name: 'Acme' });
  });

  it('flags required name and invalid website with stable keys', () => {
    const r = accountPayload({ ...base, name: '  ', website: 'ftp://x.y' }, SLUG);
    expect(r).toEqual({ ok: false, errors: { name: 'required', website: 'url' } });
  });

  it('flags a name over 200 chars as too_long', () => {
    const r = accountPayload({ ...base, name: 'x'.repeat(201) }, SLUG);
    expect(r).toEqual({ ok: false, errors: { name: 'too_long' } });
  });
});

describe('contactPayload', () => {
  const base = { firstName: 'Ada', lastName: 'Lovelace', email: '', phone: '', jobTitle: '', accountId: '' };

  it('maps empty email/account to null', () => {
    const r = contactPayload(base, SLUG);
    expect(r).toEqual({
      ok: true,
      data: { tenantSlug: SLUG, firstName: 'Ada', lastName: 'Lovelace', email: null, phone: null, jobTitle: null, accountId: null },
    });
  });

  it('accepts an account and a valid email', () => {
    const r = contactPayload({ ...base, email: 'ada@example.com', accountId: ACC }, SLUG);
    expect(r.ok && r.data).toMatchObject({ email: 'ada@example.com', accountId: ACC });
  });

  it('flags missing names and bad email', () => {
    const r = contactPayload({ ...base, firstName: '', lastName: ' ', email: 'nope' }, SLUG);
    expect(r).toEqual({ ok: false, errors: { firstName: 'required', lastName: 'required', email: 'email' } });
  });
});

describe('dealPayload', () => {
  const base = { title: 'Big deal', accountId: ACC, contactId: '', amount: '1500.50', currency: 'chf', expectedCloseDate: '' };

  it('normalizes currency to upper case, empty contact/date to null', () => {
    const r = dealPayload(base, SLUG);
    expect(r.ok && r.data).toMatchObject({
      tenantSlug: SLUG, title: 'Big deal', accountId: ACC, contactId: null,
      amount: '1500.50', currency: 'CHF', expectedCloseDate: null,
    });
  });

  it('never sends stage (pipeline stage control is task 4)', () => {
    const r = dealPayload({ ...base, contactId: CON, expectedCloseDate: '2026-03-05' }, SLUG, ID);
    expect(r.ok && r.data).toMatchObject({ id: ID, contactId: CON, expectedCloseDate: '2026-03-05' });
    expect(r.ok && 'stage' in r.data && Object.keys(r.data).includes('stage') && (r.data as { stage?: unknown }).stage !== 'lead').toBe(false);
  });

  it('flags account required, bad amount, bad currency, bad date', () => {
    const r = dealPayload({ ...base, accountId: '', amount: '12.345', currency: 'EU', expectedCloseDate: '2026-02-31' }, SLUG);
    expect(r).toEqual({ ok: false, errors: { accountId: 'required', amount: 'amount', currency: 'currency', expectedCloseDate: 'date' } });
  });

  it('rejects negative amount and scientific notation', () => {
    expect(dealPayload({ ...base, amount: '-1' }, SLUG)).toEqual({ ok: false, errors: { amount: 'amount' } });
    expect(dealPayload({ ...base, amount: '1e3' }, SLUG)).toEqual({ ok: false, errors: { amount: 'amount' } });
  });

  it('empty amount is required', () => {
    expect(dealPayload({ ...base, amount: '' }, SLUG)).toEqual({ ok: false, errors: { amount: 'required' } });
  });
});
