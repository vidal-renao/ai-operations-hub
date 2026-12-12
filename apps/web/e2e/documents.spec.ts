import { expect, test } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';

/**
 * /documents renders (spec 0014, FR-DOCFIX-01) in demo mode (full permissions).
 * Real upload against storage is NOT covered here (needs Supabase Storage: Unknown).
 */
const TENANT = process.env['E2E_TENANT'] ?? 'novatech-msp';
const ACCESS_KEY = process.env['E2E_ACCESS_KEY'];
const HAS_DB = process.env['E2E_DATABASE'] === '1';
const APP_ALERT = '[role="alert"]:not(#__next-route-announcer__)';
const url = `/app/${TENANT}/documents`;
const LOCALES = [{ locale: 'es', d: es.documents }, { locale: 'en', d: en.documents }] as const;

test.describe('documents page (need E2E_ACCESS_KEY and database)', () => {
  test.skip(!HAS_DB, 'Requires seeded database: set E2E_DATABASE=1');
  test.skip(!ACCESS_KEY, 'Requires E2E_ACCESS_KEY');
  test.use({ extraHTTPHeaders: ACCESS_KEY ? { 'x-access-key': ACCESS_KEY } : {} });

  for (const { locale, d } of LOCALES) {
    test(`renders title and upload panel without alerts (${locale})`, async ({ browser }) => {
      const ctx = await browser.newContext({ locale, extraHTTPHeaders: { 'x-access-key': ACCESS_KEY ?? '' } });
      const page = await ctx.newPage();
      const res = await page.goto(url);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1, name: d.title })).toBeVisible();
      await expect(page.getByText(d.upload).first()).toBeVisible();
      await expect(page.locator(APP_ALERT)).toHaveCount(0);
      await ctx.close();
    });
  }
});
