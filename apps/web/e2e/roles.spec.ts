import { expect, test } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';

/**
 * Role editor UI (spec 0012, T-0701b task 6): create / edit roles in demo mode (full permissions).
 * Real-session scenarios (Admin without `*`, self-lockout, stale) come in task 8.
 */
const TENANT = process.env['E2E_TENANT'] ?? 'novatech-msp';
const ACCESS_KEY = process.env['E2E_ACCESS_KEY'];
const HAS_DB = process.env['E2E_DATABASE'] === '1';
const APP_ALERT = '[role="alert"]:not(#__next-route-announcer__)';
const url = `/app/${TENANT}/admin/users`;
const LOCALES = [{ locale: 'es', p: es.platform }, { locale: 'en', p: en.platform }] as const;

test.describe('role editor UI (need E2E_ACCESS_KEY and database)', () => {
  test.skip(!HAS_DB, 'Requires seeded database: set E2E_DATABASE=1');
  test.skip(!ACCESS_KEY, 'Requires E2E_ACCESS_KEY');
  test.use({ extraHTTPHeaders: ACCESS_KEY ? { 'x-access-key': ACCESS_KEY } : {} });

  for (const { locale, p } of LOCALES) {
    test.describe(`locale ${locale}`, () => {
      test.use({ locale });
      const u = p.users;
      const roleName = `E2E ${locale} ${Date.now()}`;

      test('loads without alerts and offers the new-role button', async ({ page }) => {
        await page.goto(url);
        await expect(page.getByRole('button', { name: u.roles_ui.new })).toBeVisible();
        await expect(page.locator(APP_ALERT)).toHaveCount(0);
      });

      test('empty name shows an error and focuses the name field', async ({ page }) => {
        await page.goto(url);
        await page.getByRole('button', { name: u.roles_ui.new }).click();
        await page.getByRole('button', { name: u.roles_ui.create }).click();
        await expect(page.getByLabel(u.roles_ui.name)).toBeFocused();
        await expect(page.locator(APP_ALERT).first()).toBeVisible();
      });

      test('create, then edit adding a permission', async ({ page }) => {
        await page.goto(url);
        await page.getByRole('button', { name: u.roles_ui.new }).click();
        await page.getByLabel(u.roles_ui.name).fill(roleName);
        await page.getByLabel(u.perm.crm_record_view).check();
        await page.getByRole('button', { name: u.roles_ui.create }).click();
        const card = page.getByRole('listitem').filter({ hasText: roleName });
        await expect(card).toBeVisible();
        await expect(card).toContainText('crm.record.view');

        await card.getByRole('button', { name: u.roles_ui.edit_for.replace('{name}', roleName) }).click();
        await page.getByLabel(u.perm.itsm_ticket_view).check();
        await page.getByRole('button', { name: u.roles_ui.save }).click();
        await expect(page.getByRole('listitem').filter({ hasText: roleName })).toContainText('itsm.ticket.view');
      });

      test('a duplicate name is rejected', async ({ page }) => {
        await page.goto(url);
        await page.getByRole('button', { name: u.roles_ui.new }).click();
        await page.getByLabel(u.roles_ui.name).fill(roleName);
        await page.getByRole('button', { name: u.roles_ui.create }).click();
        await expect(page.getByLabel(u.roles_ui.name)).toHaveAttribute('aria-invalid', 'true');
      });
    });
  }
});
