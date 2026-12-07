import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  buildCreateAuditPayload,
  buildUpdateAuditPayload,
} from '../crm-audit.js';

const PII_VALUES = ['Ada', 'Lovelace', 'ada@example.com', '+41 79 000 00 00'];

describe('crm audit payload builder — PII redaction (FR-CRM-09 AC2/AC3)', () => {
  it('create: contact PII fields hold the literal [redacted], never the value', () => {
    const payload = buildCreateAuditPayload('crm_contact', {
      first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com',
      phone: '+41 79 000 00 00', job_title: 'CTO',
    });
    expect(payload).toMatchObject({
      first_name: REDACTED, last_name: REDACTED, email: REDACTED, phone: REDACTED, job_title: 'CTO',
    });
    const json = JSON.stringify(payload);
    for (const v of PII_VALUES) expect(json).not.toContain(v);
    expect(REDACTED).toBe('[redacted]');
  });

  it('update: only changed fields; PII from/to are redacted, non-PII keep values', () => {
    const payload = buildUpdateAuditPayload(
      'crm_contact',
      { first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com', job_title: 'CTO' },
      { first_name: 'Augusta', last_name: 'Lovelace', email: 'aug@example.com', job_title: 'CEO' },
    );
    expect(payload).toEqual({
      first_name: { from: REDACTED, to: REDACTED },
      email: { from: REDACTED, to: REDACTED },
      job_title: { from: 'CTO', to: 'CEO' },
    });
    const json = JSON.stringify(payload);
    for (const v of ['Ada', 'Augusta', 'ada@example.com', 'aug@example.com']) {
      expect(json).not.toContain(v);
    }
  });

  it('update: deal stage change is audited as { from, to }; same stage yields empty payload', () => {
    expect(buildUpdateAuditPayload('crm_deal', { stage: 'lead' }, { stage: 'won' }))
      .toEqual({ stage: { from: 'lead', to: 'won' } });
    expect(buildUpdateAuditPayload('crm_deal', { stage: 'lead' }, { stage: 'lead' })).toEqual({});
  });

  it('does not redact phone on accounts (PII list applies to contacts only)', () => {
    expect(buildCreateAuditPayload('crm_account', { name: 'Acme', phone: '123' }))
      .toEqual({ name: 'Acme', phone: '123' });
  });
});

describe('crm audit field maps are typed per entity', () => {
  it('a misspelt key fails typecheck (checked by tsc via @ts-expect-error)', () => {
    // @ts-expect-error `frist_name` is not a crm_contact audit key
    buildCreateAuditPayload('crm_contact', { frist_name: 'Ada' });
    // @ts-expect-error `stage` is not a crm_account audit key
    buildUpdateAuditPayload('crm_account', { name: 'A' }, { stage: 'won' });
    expect(buildCreateAuditPayload('crm_account', { name: 'A' })).toEqual({ name: 'A' });
  });
});
