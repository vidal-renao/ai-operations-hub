import { expect, test } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';

/**
 * CRM E2E smoke (OQ-009, option A).
 *
 * Gate: the app is protected by a shared ACCESS_KEY. The middleware also accepts
 * the `x-access-key` header (see src/lib/gate.ts), so we send E2E_ACCESS_KEY that way
 * and never touch the cookie. The key is read from the environment only.
 *
 * Every CRM page resolves the tenant/permissions through the database, so tests
 * that render a CRM page run only when E2E_DATABASE=1 (seeded demo tenants).
 */
const TENANT = process.env['E2E_TENANT'] ?? 'novatech-msp'; // slug from packages/db/src/seed.ts
const ACCESS_KEY = process.env['E2E_ACCESS_KEY'];
const HAS_DB = process.env['E2E_DATABASE'] === '1';
const SEEDED_ACCOUNT = 'Muster Logistik AG'; // packages/db/src/seed-crm.ts, novatech-msp

// Next.js injects its own route announcer (role=alert, id=__next-route-announcer__); it is not app UI.
const APP_ALERT = '[role="alert"]:not(#__next-route-announcer__)';

const base = `/app/${TENANT}/crm`;

const LOCALES = [
  { locale: 'es', crm: es.crm },
  { locale: 'en', crm: en.crm },
] as const;

const SECTIONS = ['accounts', 'contacts', 'deals'] as const;

test.describe('access gate (no database needed)', () => {
  test('unauthenticated CRM request is redirected to /gate', async ({ page }) => {
    await page.goto(`${base}/accounts`);
    await expect(page).toHaveURL(/\/gate\?from=/);
    await expect(page.getByLabel('Access key')).toBeVisible();
  });

  test('gate page: exactly one h1 and no role=alert on initial load', async ({ page }) => {
    await page.goto('/gate');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator(APP_ALERT)).toHaveCount(0);
  });
});

test.describe('CRM pages (need E2E_ACCESS_KEY and database)', () => {
  test.skip(!HAS_DB, 'Requires seeded database: set E2E_DATABASE=1');
  test.skip(!ACCESS_KEY, 'Requires E2E_ACCESS_KEY');

  test.use({ extraHTTPHeaders: ACCESS_KEY ? { 'x-access-key': ACCESS_KEY } : {} });

  for (const { locale, crm } of LOCALES) {
    test.describe(`locale ${locale}`, () => {
      test.use({ locale });

      for (const section of SECTIONS) {
        test(`${section} list responds (not 404) with localized heading`, async ({ page }) => {
          const res = await page.goto(`${base}/${section}`);
          expect(res?.status()).toBeLessThan(400);
          await expect(page.getByRole('heading', { level: 1, name: crm[section].title })).toBeVisible();
        });

        test(`${section} "new" page loads`, async ({ page }) => {
          const res = await page.goto(`${base}/${section}/new`);
          expect(res?.status()).toBeLessThan(400);
          await expect(page.getByRole('heading', { level: 1, name: crm[section].new })).toBeVisible();
        });

        test(`${section} a11y smoke: one h1, no role=alert on load`, async ({ page }) => {
          await page.goto(`${base}/${section}`);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await expect(page.locator('h1')).toHaveCount(1);
          await expect(page.locator(APP_ALERT)).toHaveCount(0);
        });
      }
    });
  }

  test('seeded account is listed', async ({ page }) => {
    await page.goto(`${base}/accounts`);
    await expect(page.getByRole('link', { name: SEEDED_ACCOUNT })).toBeVisible();
  });
});
