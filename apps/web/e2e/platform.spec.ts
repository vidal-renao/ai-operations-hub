import { expect, test } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';

/**
 * Platform shell E2E: localized menu and pages, responsive menu, read-only admin pages.
 * Same gate/DB conventions as crm.spec.ts (x-access-key header, seeded demo tenants).
 */
const TENANT = process.env['E2E_TENANT'] ?? 'novatech-msp';
const ACCESS_KEY = process.env['E2E_ACCESS_KEY'];
const HAS_DB = process.env['E2E_DATABASE'] === '1';
const APP_ALERT = '[role="alert"]:not(#__next-route-announcer__)';
const base = `/app/${TENANT}`;

const LOCALES = [
  { locale: 'es', p: es.platform },
  { locale: 'en', p: en.platform },
] as const;

test.describe('platform shell (need E2E_ACCESS_KEY and database)', () => {
  test.skip(!HAS_DB, 'Requires seeded database: set E2E_DATABASE=1');
  test.skip(!ACCESS_KEY, 'Requires E2E_ACCESS_KEY');
  test.use({ extraHTTPHeaders: ACCESS_KEY ? { 'x-access-key': ACCESS_KEY } : {} });

  for (const { locale, p } of LOCALES) {
    test.describe(`locale ${locale}`, () => {
      test.use({ locale });

      test('sidebar and dashboard are localized', async ({ page }) => {
        await page.goto(`${base}/dashboard`);
        const nav = page.getByRole('navigation', { name: p.nav.aria });
        await expect(nav.getByRole('link', { name: p.nav.items.crm_accounts, exact: true })).toBeVisible();
        await expect(nav.getByRole('link', { name: p.nav.items.admin_users, exact: true })).toBeVisible();
        await expect(page.getByText(p.dashboard.open_pipeline, { exact: true })).toBeVisible();
        await expect(page.getByText(p.dashboard.recent_activity, { exact: true })).toBeVisible();
      });

      for (const [path, title] of [
        ['admin/users', p.users.title],
        ['itsm/assets', p.assets.title],
        ['admin/settings', p.settings.title],
        ['admin/audit', p.audit.title],
      ] as const) {
        test(`${path} responds with localized heading, one h1, no alert`, async ({ page }) => {
          const res = await page.goto(`${base}/${path}`);
          expect(res?.status()).toBeLessThan(400);
          await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
          await expect(page.locator('h1')).toHaveCount(1);
          await expect(page.locator(APP_ALERT)).toHaveCount(0);
        });
      }

      test('footer shows copyright and app version', async ({ page }) => {
        await page.goto(`${base}/dashboard`);
        const footer = page.locator('footer');
        await expect(footer).toContainText('© VIDAL ECOSYSTEM');
        await expect(footer.getByTestId('app-version')).toHaveText(/\d+\.\d+\.\d+/);
      });

      test('audit log tolerates an absurd ?page= value', async ({ page }) => {
        const res = await page.goto(`${base}/admin/audit?page=999999999`);
        expect(res?.status()).toBeLessThan(400);
        await expect(page.locator('h1')).toHaveCount(1);
      });

      test('unbuilt section shows the localized "coming soon"', async ({ page }) => {
        await page.goto(`${base}/knowledge`);
        await expect(page.getByText(p.coming_soon.label, { exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { level: 1, name: p.nav.items.knowledge })).toBeVisible();
      });
    });
  }

  test.describe('small screens', () => {
    test.use({ locale: 'en', viewport: { width: 390, height: 844 } });

    test('menu is collapsed, opens, navigates and closes itself', async ({ page }) => {
      await page.goto(`${base}/dashboard`);
      const toggle = page.getByRole('button', { name: en.platform.nav.menu });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      // Only the mobile panel is exposed to assistive tech while collapsed
      await expect(page.getByRole('navigation', { name: en.platform.nav.aria })).toHaveCount(0);
      await toggle.click();
      await expect(page.getByRole('button', { name: en.platform.nav.close })).toHaveAttribute('aria-expanded', 'true');
      await page.getByRole('navigation', { name: en.platform.nav.aria })
        .getByRole('link', { name: en.platform.nav.items.crm_accounts, exact: true }).click();
      await page.waitForURL('**/crm/accounts');
      await expect(page.getByRole('button', { name: en.platform.nav.menu })).toHaveAttribute('aria-expanded', 'false');
    });

    test('Escape closes the menu and returns focus to the toggle', async ({ page }) => {
      await page.goto(`${base}/dashboard`);
      await page.getByRole('button', { name: en.platform.nav.menu }).click();
      await expect(page.getByRole('button', { name: en.platform.nav.close })).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('Escape');
      const toggle = page.getByRole('button', { name: en.platform.nav.menu });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(toggle).toBeFocused();
    });

    test('content is not clipped horizontally', async ({ page }) => {
      await page.goto(`${base}/dashboard`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
});
