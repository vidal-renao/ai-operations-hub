import { describe, it, expect } from 'vitest';
import {
  createAccountPayload, updateAccountPayload, createContactPayload, updateContactPayload,
  createDealPayload, updateDealPayload, dealStagePayload, isStageUnchanged, shouldKeepSaved, withEmptyOption,
} from './form-payload.js';
import { DEAL_STAGES } from './schemas.js';

const SLUG = 'novatech-msp';
const ACC = '00000000-0000-4000-8000-0000000000a1';
const CON = '00000000-0000-4000-8000-0000000000c1';
const ID = '00000000-0000-4000-8000-0000000000d1';

describe('accountPayload', () => {
  const base = { name: ' Acme ', industry: '', website: '', phone: ' ', notes: '' };

  it('trims, collapses empty optionals to null and targets create', () => {
    const r = createAccountPayload(base, SLUG);
    expect(r).toEqual({
      ok: true,
      data: { tenantSlug: SLUG, name: 'Acme', industry: null, website: null, phone: null, notes: null },
    });
  });

  it('adds the id for edit', () => {
    const r = updateAccountPayload(base, SLUG, ID);
    expect(r.ok && r.data).toMatchObject({ id: ID, name: 'Acme' });
  });

  it('flags required name and invalid website with stable keys', () => {
    const r = createAccountPayload({ ...base, name: '  ', website: 'ftp://x.y' }, SLUG);
    expect(r).toEqual({ ok: false, errors: { name: 'required', website: 'url' } });
  });

  it('flags a name over 200 chars as too_long', () => {
    const r = createAccountPayload({ ...base, name: 'x'.repeat(201) }, SLUG);
    expect(r).toEqual({ ok: false, errors: { name: 'too_long' } });
  });
});

describe('contactPayload', () => {
  const base = { firstName: 'Ada', lastName: 'Lovelace', email: '', phone: '', jobTitle: '', accountId: '' };

  it('maps empty email/account to null', () => {
    const r = createContactPayload(base, SLUG);
    expect(r).toEqual({
      ok: true,
      data: { tenantSlug: SLUG, firstName: 'Ada', lastName: 'Lovelace', email: null, phone: null, jobTitle: null, accountId: null },
    });
  });

  it('accepts an account and a valid email', () => {
    const r = createContactPayload({ ...base, email: 'ada@example.com', accountId: ACC }, SLUG);
    expect(r.ok && r.data).toMatchObject({ email: 'ada@example.com', accountId: ACC });
  });

  it('flags missing names and bad email', () => {
    const r = createContactPayload({ ...base, firstName: '', lastName: ' ', email: 'nope' }, SLUG);
    expect(r).toEqual({ ok: false, errors: { firstName: 'required', lastName: 'required', email: 'email' } });
  });
});

describe('dealPayload', () => {
  const base = { title: 'Big deal', accountId: ACC, contactId: '', stage: 'qualified', amount: '1500.50', currency: 'chf', expectedCloseDate: '' };

  it('normalizes currency to upper case, empty contact/date to null', () => {
    const r = createDealPayload(base, SLUG);
    expect(r.ok && r.data).toMatchObject({
      tenantSlug: SLUG, title: 'Big deal', accountId: ACC, contactId: null, stage: 'qualified',
      amount: '1500.50', currency: 'CHF', expectedCloseDate: null,
    });
  });

  it('requires an explicit stage and amount on create (no inferred values)', () => {
    expect(createDealPayload({ ...base, stage: '', amount: '' }, SLUG))
      .toEqual({ ok: false, errors: { stage: 'required', amount: 'required' } });
  });

  it('never sends stage on update (stage changes through the stage-only control)', () => {
    const r = updateDealPayload({ ...base, contactId: CON, expectedCloseDate: '2026-03-05' }, SLUG, ID);
    expect(r.ok && r.data).toMatchObject({ id: ID, contactId: CON, expectedCloseDate: '2026-03-05' });
    expect(r.ok && Object.keys(r.data).includes('stage')).toBe(false);
  });

  it('flags account required, bad amount, bad currency, bad date', () => {
    const r = createDealPayload({ ...base, accountId: '', amount: '12.345', currency: 'EU', expectedCloseDate: '2026-02-31' }, SLUG);
    expect(r).toEqual({ ok: false, errors: { accountId: 'required', amount: 'amount', currency: 'currency', expectedCloseDate: 'date' } });
  });

  it('rejects negative amount and scientific notation', () => {
    expect(createDealPayload({ ...base, amount: '-1' }, SLUG)).toEqual({ ok: false, errors: { amount: 'amount' } });
    expect(createDealPayload({ ...base, amount: '1e3' }, SLUG)).toEqual({ ok: false, errors: { amount: 'amount' } });
  });

  it('empty amount is required', () => {
    expect(createDealPayload({ ...base, amount: '' }, SLUG)).toEqual({ ok: false, errors: { amount: 'required' } });
  });
});

describe('create vs update builders (no union, no cast needed by callers)', () => {
  const acc = { name: 'Acme', industry: '', website: '', phone: '', notes: '' };
  const con = { firstName: 'Ada', lastName: 'L', email: '', phone: '', jobTitle: '', accountId: '' };
  const deal = { title: 'D', accountId: ACC, contactId: '', stage: 'lead', amount: '1', currency: 'CHF', expectedCloseDate: '' };

  it('create payloads never carry an id', () => {
    const a = createAccountPayload(acc, SLUG);
    const c = createContactPayload(con, SLUG);
    const d = createDealPayload(deal, SLUG);
    expect(a.ok && 'id' in a.data).toBe(false);
    expect(c.ok && 'id' in c.data).toBe(false);
    expect(d.ok && 'id' in d.data).toBe(false);
  });

  it('update payloads always carry the id', () => {
    const a = updateAccountPayload(acc, SLUG, ID);
    const c = updateContactPayload(con, SLUG, ID);
    const d = updateDealPayload(deal, SLUG, ID);
    expect(a.ok && a.data.id).toBe(ID);
    expect(c.ok && c.data.id).toBe(ID);
    expect(d.ok && d.data.id).toBe(ID);
  });

  it('update validates like create (same field errors)', () => {
    expect(updateAccountPayload({ ...acc, name: ' ' }, SLUG, ID)).toEqual({ ok: false, errors: { name: 'required' } });
    expect(updateContactPayload({ ...con, email: 'x' }, SLUG, ID)).toEqual({ ok: false, errors: { email: 'email' } });
    expect(updateDealPayload({ ...deal, amount: '' }, SLUG, ID)).toEqual({ ok: false, errors: { amount: 'required' } });
  });
});

describe('dealStagePayload (FR-CRM-07)', () => {
  it.each(DEAL_STAGES)('builds a payload with only tenantSlug, id and stage for %s', (stage) => {
    expect(dealStagePayload(stage, SLUG, ID)).toEqual({ ok: true, data: { tenantSlug: SLUG, id: ID, stage } });
  });

  it('rejects values outside the enum with a stable key on the stage field', () => {
    for (const bad of ['', 'archived', 'LEAD', ' won']) {
      expect(dealStagePayload(bad, SLUG, ID), bad).toEqual({ ok: false, errors: { stage: 'invalid' } });
    }
  });
});

describe('isStageUnchanged (no-op stage change must not be saved)', () => {
  it('is true only when the selected stage equals the current one', () => {
    expect(isStageUnchanged('lead', 'lead')).toBe(true);
    expect(isStageUnchanged('won', 'lead')).toBe(false);
  });
});

describe('shouldKeepSaved (own save refreshed the prop; keep the "saved" status)', () => {
  it('keeps it when the prop moved to exactly the stage we just submitted', () => {
    expect(shouldKeepSaved('lead', 'won', 'won')).toBe(true);
  });
  it('drops it when the prop moved to a different stage (external change)', () => {
    expect(shouldKeepSaved('lead', 'lost', 'won')).toBe(false);
  });
  it('drops it when nothing was submitted', () => {
    expect(shouldKeepSaved('lead', 'won', null)).toBe(false);
  });
  it('drops it when the prop did not change', () => {
    expect(shouldKeepSaved('won', 'won', 'won')).toBe(false);
  });
});

describe('withEmptyOption (SelectField emptyLabel)', () => {
  const opts = [{ value: 'a', label: 'A' }];
  it('adds no empty option when emptyLabel is omitted', () => {
    expect(withEmptyOption(opts, undefined)).toEqual(opts);
  });
  it('prepends the empty option when emptyLabel is given', () => {
    expect(withEmptyOption(opts, 'None')).toEqual([{ value: '', label: 'None' }, ...opts]);
  });
});
