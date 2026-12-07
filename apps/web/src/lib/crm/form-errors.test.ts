import { describe, it, expect } from 'vitest';
import { mapMutationError, CRM_ERROR_KEYS } from './form-errors.js';

const CONTACT_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'jobTitle', 'accountId'] as const;
const DEAL_FIELDS = ['title', 'accountId', 'contactId', 'amount', 'currency', 'expectedCloseDate'] as const;

function trpcError(code: string, message: string, extra: Record<string, unknown> = {}): unknown {
  return { message, data: { code, httpStatus: 400, path: 'crm.createDeal', ...extra } };
}

describe('mapMutationError — BAD_REQUEST cause.field -> form field (spec FR-CRM-03 AC2)', () => {
  it('maps cause.field = accountId to the accountId field with the "reference" key', () => {
    const err = Object.assign(new Error('Invalid reference: accountId'), { cause: { field: 'accountId' }, data: { code: 'BAD_REQUEST' } });
    expect(mapMutationError(err, DEAL_FIELDS)).toEqual({ fields: { accountId: 'reference' } });
  });

  it('maps cause.field = contactId (data.cause variant)', () => {
    const err = trpcError('BAD_REQUEST', 'Invalid reference: contactId', { cause: { field: 'contactId' } });
    expect(mapMutationError(err, DEAL_FIELDS)).toEqual({ fields: { contactId: 'reference' } });
  });

  it('falls back to the stable "Invalid reference: <field>" message when the client does not receive cause', () => {
    const err = trpcError('BAD_REQUEST', 'Invalid reference: accountId');
    expect(mapMutationError(err, CONTACT_FIELDS)).toEqual({ fields: { accountId: 'reference' } });
  });

  it('ignores a reference field the form does not have (form-level generic error)', () => {
    const err = trpcError('BAD_REQUEST', 'Invalid reference: contactId');
    expect(mapMutationError(err, ['name'])).toEqual({ fields: {}, form: 'generic' });
  });
});

describe('mapMutationError — Zod BAD_REQUEST issues from the server', () => {
  const zodMessage = (issues: unknown[]): string => JSON.stringify(issues, null, 2);

  it('too_small string -> required; too_big -> too_long', () => {
    const msg = zodMessage([
      { code: 'too_small', type: 'string', minimum: 1, path: ['title'], message: 'x' },
      { code: 'too_big', type: 'string', maximum: 40, path: ['phone'], message: 'x' },
    ]);
    expect(mapMutationError(trpcError('BAD_REQUEST', msg), [...DEAL_FIELDS, 'phone'])).toEqual({
      fields: { title: 'required', phone: 'too_long' },
    });
  });

  it('field-specific keys for email, amount, currency, date', () => {
    const msg = zodMessage([
      { code: 'invalid_string', validation: 'email', path: ['email'], message: 'x' },
      { code: 'invalid_string', validation: 'regex', path: ['amount'], message: 'x' },
      { code: 'invalid_string', validation: 'regex', path: ['currency'], message: 'x' },
      { code: 'custom', path: ['expectedCloseDate'], message: 'x' },
    ]);
    expect(mapMutationError(trpcError('BAD_REQUEST', msg), ['email', ...DEAL_FIELDS]).fields).toEqual({
      email: 'email', amount: 'amount', currency: 'currency', expectedCloseDate: 'date',
    });
  });

  it('website (url + custom refine) -> url', () => {
    const msg = zodMessage([{ code: 'custom', path: ['website'], message: 'website must be an http(s) URL' }]);
    expect(mapMutationError(trpcError('BAD_REQUEST', msg), ['name', 'website']).fields).toEqual({ website: 'url' });
  });

  it('an issue on a field the form does not render becomes a generic form error', () => {
    const msg = zodMessage([{ code: 'invalid_string', validation: 'uuid', path: ['tenantSlug'], message: 'x' }]);
    expect(mapMutationError(trpcError('BAD_REQUEST', msg), DEAL_FIELDS)).toEqual({ fields: {}, form: 'generic' });
  });

  it('keeps the first issue per field', () => {
    const msg = zodMessage([
      { code: 'too_small', type: 'string', minimum: 1, path: ['title'], message: 'a' },
      { code: 'too_big', type: 'string', maximum: 1, path: ['title'], message: 'b' },
    ]);
    expect(mapMutationError(trpcError('BAD_REQUEST', msg), DEAL_FIELDS).fields).toEqual({ title: 'required' });
  });
});

describe('mapMutationError — form-level errors never leak the raw server message', () => {
  it('FORBIDDEN -> forbidden', () => {
    expect(mapMutationError(trpcError('FORBIDDEN', 'Missing permission: crm.record.manage'), DEAL_FIELDS))
      .toEqual({ fields: {}, form: 'forbidden' });
  });

  it('NOT_FOUND -> not_found', () => {
    expect(mapMutationError(trpcError('NOT_FOUND', 'Deal not found'), DEAL_FIELDS))
      .toEqual({ fields: {}, form: 'not_found' });
  });

  it('INTERNAL_SERVER_ERROR and plain Error -> generic, without the message', () => {
    const a = mapMutationError(trpcError('INTERNAL_SERVER_ERROR', 'secret sql detail'), DEAL_FIELDS);
    const b = mapMutationError(new Error('secret sql detail'), DEAL_FIELDS);
    const c = mapMutationError('boom', DEAL_FIELDS);
    for (const r of [a, b, c]) {
      expect(r).toEqual({ fields: {}, form: 'generic' });
      expect(JSON.stringify(r)).not.toContain('secret');
    }
  });

  it('BAD_REQUEST with unparseable message -> generic', () => {
    expect(mapMutationError(trpcError('BAD_REQUEST', 'not json'), DEAL_FIELDS)).toEqual({ fields: {}, form: 'generic' });
  });
});

describe('CRM_ERROR_KEYS', () => {
  it('lists every key the mapper can emit', () => {
    expect([...CRM_ERROR_KEYS].sort()).toEqual(
      ['amount', 'currency', 'date', 'email', 'invalid', 'reference', 'required', 'too_long', 'url'],
    );
  });
});
