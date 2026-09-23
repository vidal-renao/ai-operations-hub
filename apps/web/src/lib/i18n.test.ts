import { describe, it, expect } from 'vitest';
import { translateFrom, getNamespace, resolveKey, i18nCatalog } from './i18n.js';

// Keys that must exist and be non-empty strings in BOTH locales.
// Add entries here whenever a new namespace/key is added to the catalog.
const REQUIRED_KEYS: { ns: string; key: string }[] = [
  // itsm.tickets
  { ns: 'itsm.tickets', key: 'title' },
  { ns: 'itsm.tickets', key: 'new' },
  { ns: 'itsm.tickets', key: 'status.open' },
  { ns: 'itsm.tickets', key: 'status.in_progress' },
  { ns: 'itsm.tickets', key: 'status.resolved' },
  { ns: 'itsm.tickets', key: 'status.closed' },
  { ns: 'itsm.tickets', key: 'priority.low' },
  { ns: 'itsm.tickets', key: 'priority.high' },
  { ns: 'itsm.tickets', key: 'filters.all_statuses' },
  { ns: 'itsm.tickets', key: 'filters.all_priorities' },
  { ns: 'itsm.tickets', key: 'form.submit_create' },
  { ns: 'itsm.tickets', key: 'form.submit_update' },
  { ns: 'itsm.tickets', key: 'detail.comments' },
  { ns: 'itsm.tickets', key: 'detail.back' },
  { ns: 'itsm.tickets', key: 'detail.summarize' },
  { ns: 'itsm.tickets', key: 'detail.summarize_done' },
  { ns: 'itsm.tickets', key: 'detail.summarize_error' },
  // workflows
  { ns: 'workflows', key: 'title' },
  { ns: 'workflows', key: 'empty' },
  { ns: 'workflows', key: 'install_reference' },
  { ns: 'workflows', key: 'status.draft' },
  { ns: 'workflows', key: 'status.active' },
  { ns: 'workflows', key: 'builder.save' },
  { ns: 'workflows', key: 'builder.saved' },
  { ns: 'workflows', key: 'builder.validation_failed' },
  { ns: 'workflows', key: 'builder.add_node' },
  { ns: 'workflows', key: 'builder.node_types.trigger' },
  { ns: 'workflows', key: 'builder.node_types.branch' },
  { ns: 'workflows', key: 'builder.connect_hint' },
  { ns: 'workflows', key: 'runs.title' },
  { ns: 'workflows', key: 'runs.run_now' },
  { ns: 'workflows', key: 'runs.status.queued' },
  { ns: 'workflows', key: 'runs.status.succeeded' },
  { ns: 'workflows', key: 'runs.status.failed' },
  { ns: 'workflows', key: 'runs.queue_unavailable' },
  // copilot
  { ns: 'copilot', key: 'title' },
  { ns: 'copilot', key: 'subtitle' },
  { ns: 'copilot', key: 'placeholder' },
  { ns: 'copilot', key: 'send' },
  { ns: 'copilot', key: 'grounded' },
  { ns: 'copilot', key: 'empty' },
  { ns: 'copilot', key: 'limit_reached' },
  // production-complete application chrome
  { ns: 'dashboard', key: 'activity.title' },
  { ns: 'dashboard', key: 'tickets.cta' },
  { ns: 'marketplace', key: 'activate' },
  { ns: 'admin.audit', key: 'pagination' },
  { ns: 'admin.users', key: 'permissions.platform_admin' },
  { ns: 'scaffold', key: 'body' },
  { ns: 'not_found', key: 'title' },
  { ns: 'gate', key: 'submit' },
];

describe('i18n catalog smoke', () => {
  describe('namespace resolution regression (must not return empty object)', () => {
    it('getNamespace returns non-empty object for top-level namespace', () => {
      const ns = getNamespace(i18nCatalog['en'], 'copilot');
      expect(Object.keys(ns).length).toBeGreaterThan(0);
    });

    it('getNamespace returns non-empty object for nested namespace', () => {
      const ns = getNamespace(i18nCatalog['en'], 'itsm.tickets');
      expect(Object.keys(ns).length).toBeGreaterThan(0);
    });

    it('getNamespace returns {} for unknown namespace (no silent corruption)', () => {
      const ns = getNamespace(i18nCatalog['en'], 'does.not.exist');
      expect(ns).toEqual({});
    });
  });

  describe('resolveKey', () => {
    it('resolves a simple key', () => {
      const ns = getNamespace(i18nCatalog['en'], 'copilot');
      expect(resolveKey(ns, 'title')).toBe('AI Copilot');
    });

    it('resolves a dot-path key', () => {
      const ns = getNamespace(i18nCatalog['en'], 'itsm.tickets');
      expect(resolveKey(ns, 'status.open')).toBe('Open');
    });

    it('returns empty string for unknown key', () => {
      const ns = getNamespace(i18nCatalog['en'], 'copilot');
      expect(resolveKey(ns, 'nonexistent')).toBe('');
    });

    it('never returns "[object Object]"', () => {
      // This was the original bug symptom
      const ns = getNamespace(i18nCatalog['en'], 'copilot');
      const value = resolveKey(ns, 'title');
      expect(value).not.toBe('[object Object]');
    });
  });

  for (const locale of ['en', 'es', 'de'] as const) {
    describe(`locale: ${locale}`, () => {
      for (const { ns, key } of REQUIRED_KEYS) {
        it(`${ns} → ${key}`, () => {
          const value = translateFrom(i18nCatalog[locale], ns, key);
          expect(typeof value).toBe('string');
          expect(value.length).toBeGreaterThan(0);
          expect(value).not.toBe('[object Object]');
        });
      }
    });
  }
});
