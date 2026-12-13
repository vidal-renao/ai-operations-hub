import { describe, it, expect } from 'vitest';
import en from '../../messages/en.json';
import es from '../../messages/es.json';
import { DEAL_STAGES } from './crm/schemas.js';
import { CRM_ERROR_KEYS } from './crm/form-errors.js';
import { SETTINGS_ERROR_KEYS } from './settings/form-errors';
import { MEMBERS_ERROR_KEYS } from './members/form-errors.js';

/** Flattens nested messages into `a.b.c` leaf paths (arrays are treated as leaves). */
function leafPaths(node: unknown, prefix = ''): string[] {
  if (typeof node === 'object' && node !== null && !Array.isArray(node)) {
    return Object.entries(node).flatMap(([k, v]) => leafPaths(v, prefix ? `${prefix}.${k}` : k));
  }
  return [prefix];
}

function leafValues(node: unknown): string[] {
  if (typeof node === 'object' && node !== null && !Array.isArray(node)) return Object.values(node).flatMap(leafValues);
  return [String(node)];
}

function get(node: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((cur, p) => (typeof cur === 'object' && cur !== null ? (cur as Record<string, unknown>)[p] : undefined), node);
}

describe('i18n key parity (NFR-CRM-04)', () => {
  it('es.json and en.json have identical key sets', () => {
    const e = new Set(leafPaths(en));
    const s = new Set(leafPaths(es));
    expect([...e].filter((k) => !s.has(k))).toEqual([]);
    expect([...s].filter((k) => !e.has(k))).toEqual([]);
  });

  it('every message is a non-empty string in both locales', () => {
    for (const catalog of [en, es]) {
      for (const p of leafPaths(catalog)) {
        const v = get(catalog, p);
        expect(typeof v, p).toBe('string');
        expect((v as string).trim().length, p).toBeGreaterThan(0);
      }
    }
  });

  it('has the crm namespace with all three entities', () => {
    for (const c of [en, es]) {
      for (const ns of ['accounts', 'contacts', 'deals']) {
        expect(Object.keys((get(c, `crm.${ns}`) as object | undefined) ?? {}).length, ns).toBeGreaterThan(0);
      }
    }
  });

  it('has a label for every deal stage and every form error key', () => {
    for (const c of [en, es]) {
      for (const s of DEAL_STAGES) expect(typeof get(c, `crm.stage.${s}`), `stage.${s}`).toBe('string');
      for (const k of CRM_ERROR_KEYS) expect(typeof get(c, `crm.errors.${k}`), `errors.${k}`).toBe('string');
      for (const k of ['forbidden', 'not_found', 'generic']) expect(typeof get(c, `crm.errors.form_${k}`), k).toBe('string');
    }
  });

  it('crm values only use the placeholders the pages substitute', () => {
    for (const c of [en, es]) {
      for (const v of leafValues(c.crm)) {
        for (const m of v.matchAll(/\{(\w+)\}/g)) {
          expect(['count', 'page', 'pages', 'total']).toContain(m[1]);
        }
      }
    }
  });
});

describe('crm i18n keys added for the audit fixes', () => {
  it.each(['crm.error.title', 'crm.error.body', 'crm.error.retry', 'crm.common.truncated_totals', 'crm.common.url_hint', 'crm.accounts.detail.open_total_partial', 'crm.common.forbidden_title', 'crm.errors.summary', 'crm.deals.stage_form.title', 'crm.deals.stage_form.label', 'crm.deals.stage_form.submit', 'crm.deals.stage_form.saved'])(
    '%s exists in both locales', (k) => {
      expect(typeof get(en, k), k).toBe('string');
      expect(typeof get(es, k), k).toBe('string');
    },
  );
});

describe('crm.common.select_stage was removed with the empty stage option', () => {
  it('is absent from both locales', () => {
    expect(get(en, 'crm.common.select_stage')).toBeUndefined();
    expect(get(es, 'crm.common.select_stage')).toBeUndefined();
  });
});

describe('platform.users invitation messages (T-0701 task 6)', () => {
  it('has a message for every members error key in both locales', () => {
    for (const c of [en, es]) {
      for (const k of MEMBERS_ERROR_KEYS) expect(typeof get(c, `platform.users.errors.${k}`), k).toBe('string');
      for (const s of ['usable', 'expired', 'revoked', 'accepted']) expect(typeof get(c, `platform.users.inv.state_${s}`), s).toBe('string');
    }
  });
});

describe('platform.settings editing messages (T-0702a task 7)', () => {
  const EDIT = ['profile_title', 'name_label', 'name_hint', 'save', 'saving', 'name_saved', 'fixed_title', 'fixed_hint', 'policy_title', 'policy_intro', 'ttl_label', 'ttl_hint', 'pending_label', 'pending_hint', 'policy_saved', 'policy_readonly', 'policy_current', 'reload'];
  it('has a message for every settings error key and edit label in both locales', () => {
    for (const c of [en, es]) {
      for (const k of SETTINGS_ERROR_KEYS) expect(typeof get(c, `platform.settings.errors.${k}`), k).toBe('string');
      expect(typeof get(c, 'platform.settings.errors.summary')).toBe('string');
      for (const k of EDIT) expect(typeof get(c, `platform.settings.edit.${k}`), k).toBe('string');
    }
  });
  it('policy_current substitutes only {days} and {max}', () => {
    for (const c of [en, es]) {
      const v = get(c, 'platform.settings.edit.policy_current') as string;
      expect([...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()).toEqual(['days', 'max']);
    }
  });
});

describe('auth sign-in error messages (OQ-040)', () => {
  it.each(['AccessDenied', 'MissingEmail', 'Configuration', 'default'])('auth.errors.%s exists in both locales', (k) => {
    expect(typeof get(en, `auth.errors.${k}`), k).toBe('string');
    expect(typeof get(es, `auth.errors.${k}`), k).toBe('string');
  });
});
