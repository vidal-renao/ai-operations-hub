import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import es from '../../messages/es.json';
import { formatAmount, labelFor, makeT, navItemKey, navLabel, relativeTime, sectionLabel } from './platform-text';

const enP = en.platform as Record<string, unknown>;
const esP = es.platform as Record<string, unknown>;

describe('platform text helpers', () => {
  it('fills variables and returns empty string for a missing key', () => {
    const t = makeT(esP);
    expect(t('dashboard.accounts_contacts', { accounts: 3, contacts: 4 })).toBe('3 cuentas · 4 contactos');
    expect(t('does.not.exist')).toBe('');
  });

  it('maps hrefs to nav keys and falls back to the manifest label', () => {
    expect(navItemKey('/crm/accounts')).toBe('crm_accounts');
    expect(navItemKey('/dashboard')).toBe('dashboard');
    expect(navLabel(esP, '/crm/accounts', 'Accounts')).toBe('Cuentas');
    expect(navLabel(esP, '/brand/new', 'Fallback')).toBe('Fallback');
    expect(sectionLabel(enP, 'admin', 'x')).toBe('Administration');
    expect(sectionLabel(enP, 'zzz', 'Fallback')).toBe('Fallback');
  });

  it('labels data codes with a readable fallback', () => {
    expect(labelFor(esP, 'industry', 'it_msp')).toBe('TI / MSP');
    expect(labelFor(esP, 'industry', 'space_travel')).toBe('Space travel');
  });

  it('formats relative time per locale', () => {
    const now = Date.parse('2026-12-07T12:00:00Z');
    expect(relativeTime(new Date(now - 5 * 60 * 1000), 'en', now)).toBe('5 minutes ago');
    expect(relativeTime(new Date(now - 5 * 60 * 1000), 'es', now)).toBe('hace 5 minutos');
    expect(relativeTime(new Date(now - 10 * 1000), 'en', now)).toBe('now');
    expect(relativeTime(new Date(now - 3 * 86400 * 1000), 'en', now)).toBe('3 days ago');
  });

  it('formats amounts without cross-currency assumptions', () => {
    expect(formatAmount(50900, 'en')).toMatch(/50.900/);
  });

  it('every manifest nav entry has a translation in both locales', async () => {
    const { getAllManifests } = await import('@hub/modules');
    const hrefs = getAllManifests().flatMap((m) => m.nav.map((n) => n.href));
    for (const href of hrefs) {
      expect(navLabel(enP, href, ''), `en ${href}`).not.toBe('');
      expect(navLabel(esP, href, ''), `es ${href}`).not.toBe('');
    }
  });
});
