import { describe, expect, it } from 'vitest';
import { decideLanding } from './auth-landing.js';

const t = (slug: string, name: string) => ({ slug, name, industry: 'it' });

describe('decideLanding (tenant picker, spec 0009 "tenant picker if >1 membership")', () => {
  it('no memberships → none (the user is signed in but has nowhere to go)', () => {
    expect(decideLanding([])).toEqual({ kind: 'none' });
  });

  it('exactly one membership → redirect straight to that tenant', () => {
    expect(decideLanding([t('acme', 'Acme')])).toEqual({ kind: 'redirect', slug: 'acme' });
  });

  it('several memberships → pick, sorted by name (case-insensitive) for a stable order', () => {
    const r = decideLanding([t('b', 'beta'), t('c', 'Gamma'), t('a', 'Alpha')]);
    expect(r).toEqual({ kind: 'pick', tenants: [t('a', 'Alpha'), t('b', 'beta'), t('c', 'Gamma')] });
  });

  it('does not mutate its input', () => {
    const input = [t('b', 'B'), t('a', 'A')];
    decideLanding(input);
    expect(input.map((x) => x.slug)).toEqual(['b', 'a']);
  });
});
