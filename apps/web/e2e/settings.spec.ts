import { expect, test } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';

/**
 * Organisation settings UI (spec 0015, T-0702a task 7) in demo mode (full permissions).
 * Edits are reverted at the end of each test so the seeded tenant keeps its name and defaults.
 */
const TENANT = process.env['E2E_TENANT'] ?? 'novatech-msp';
const ACCESS_KEY = process.env['E2E_ACCESS_KEY'];
const HAS_DB = process.env['E2E_DATABASE'] === '1';
const APP_ALERT = '[role="alert"]:not(#__next-route-announcer__)';
const url = `/app/${TENANT}/admin/settings`;
const LOCALES = [{ locale: 'es', p: es.platform }, { locale: 'en', p: en.platform }] as const;

test.describe('settings UI (need E2E_ACCESS_KEY and database)', () => {
  test.skip(!HAS_DB, 'Requires seeded database: set E2E_DATABASE=1');
  test.skip(!ACCESS_KEY, 'Requires E2E_ACCESS_KEY');
  test.use({ extraHTTPHeaders: ACCESS_KEY ? { 'x-access-key': ACCESS_KEY } : {} });
  test.describe.configure({ mode: 'serial' });

  for (const { locale, p } of LOCALES) {
    test.describe(`locale ${locale}`, () => {
      test.use({ locale });
      const s = p.settings;
      const e = s.edit;

      test('loads with both forms and no alerts; fixed values have no inputs', async ({ page }) => {
        await page.goto(url);
        await expect(page.getByRole('heading', { level: 1, name: s.title })).toBeVisible();
        await expect(page.getByLabel(e.name_label)).toBeVisible();
        await expect(page.getByLabel(e.ttl_label)).toBeVisible();
        await expect(page.getByLabel(e.pending_label)).toBeVisible();
        await expect(page.locator(APP_ALERT)).toHaveCount(0);
        await expect(page.getByLabel(s.identifier)).toHaveCount(0);
        await expect(page.getByLabel(s.region)).toHaveCount(0);
      });

      test('an empty name and out-of-range policy values show field errors with focus', async ({ page }) => {
        await page.goto(url);
        await page.getByLabel(e.name_label).fill('   ');
        await page.getByRole('button', { name: e.save }).first().click();
        await expect(page.getByLabel(e.name_label)).toBeFocused();
        await expect(page.getByText(s.errors.invalid_name)).toBeVisible();

        await page.getByLabel(e.ttl_label).fill('31');
        await page.getByRole('button', { name: e.save }).nth(1).click();
        await expect(page.getByLabel(e.ttl_label)).toBeFocused();
        await expect(page.getByText(s.errors.invalid_ttl)).toBeVisible();

        await page.getByLabel(e.ttl_label).fill('7');
        await page.getByLabel(e.pending_label).fill('501');
        await page.getByRole('button', { name: e.save }).nth(1).click();
        await expect(page.getByLabel(e.pending_label)).toBeFocused();
        await expect(page.getByText(s.errors.invalid_pending)).toBeVisible();
      });

      test('rename the company and restore it; keyboard submit with Enter', async ({ page }) => {
        await page.goto(url);
        const input = page.getByLabel(e.name_label);
        const original = await input.inputValue();
        await input.fill(`${original} QA`);
        await input.press('Enter');
        await expect(page.getByText(e.name_saved)).toBeVisible();
        await expect(page.getByLabel(e.name_label)).toHaveValue(`${original} QA`);
        await page.reload();
        await expect(page.getByLabel(e.name_label)).toHaveValue(`${original} QA`);
        await page.getByLabel(e.name_label).fill(original);
        await page.getByRole('button', { name: e.save }).first().click();
        await expect(page.getByText(e.name_saved)).toBeVisible();
        await page.reload();
        await expect(page.getByLabel(e.name_label)).toHaveValue(original);
      });

      test('change the invitation policy and restore the defaults', async ({ page }) => {
        await page.goto(url);
        await page.getByLabel(e.ttl_label).fill('7');
        await page.getByLabel(e.pending_label).fill('50');
        await page.getByRole('button', { name: e.save }).nth(1).click();
        await expect(page.getByText(e.policy_saved)).toBeVisible();
        await page.reload();
        await expect(page.getByLabel(e.ttl_label)).toHaveValue('7');
        await expect(page.getByLabel(e.pending_label)).toHaveValue('50');
        await page.getByLabel(e.ttl_label).fill('14');
        await page.getByLabel(e.pending_label).fill('100');
        await page.getByRole('button', { name: e.save }).nth(1).click();
        await expect(page.getByText(e.policy_saved)).toBeVisible();
        await page.reload();
        await expect(page.getByLabel(e.ttl_label)).toHaveValue('14');
      });
    });
  }
});
