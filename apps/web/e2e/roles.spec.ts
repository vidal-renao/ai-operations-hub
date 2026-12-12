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

      test('delete asks for confirmation', async ({ page }) => {
        const delName = `${roleName} del`;
        await page.goto(url);
        await page.getByRole('button', { name: u.roles_ui.new }).click();
        await page.getByLabel(u.roles_ui.name).fill(delName);
        await page.getByRole('button', { name: u.roles_ui.create }).click();
        const mine = page.getByRole('listitem').filter({ hasText: delName });
        await mine.getByRole('button', { name: u.roles_ui.delete_for.replace('{name}', delName) }).click();
        await expect(page.getByRole('group', { name: u.roles_ui.delete_confirm_title })).toBeVisible();
        await page.getByRole('button', { name: u.roles_ui.cancel }).click();
        await expect(mine).toBeVisible();
        await mine.getByRole('button', { name: u.roles_ui.delete_for.replace('{name}', delName) }).click();
        await page.getByRole('button', { name: u.roles_ui.delete_confirm_button, exact: true }).click();
        await expect(page.getByRole('status').filter({ hasText: u.roles_ui.deleted })).toBeVisible();
        await expect(page.getByRole('listitem').filter({ hasText: delName })).toHaveCount(0);
      });

      test('a role with a pending invitation cannot be deleted until it is revoked', async ({ page }) => {
        const name = `${roleName} inuse`;
        const email = `roles-${locale}-${Date.now()}@example.com`;
        await page.goto(url);
        await page.getByRole('button', { name: u.roles_ui.new }).click();
        await page.getByLabel(u.roles_ui.name).fill(name);
        await page.getByRole('button', { name: u.roles_ui.create }).click();
        await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();

        await page.getByLabel(u.invite.email).fill(email);
        await page.locator('#invite-role').selectOption({ label: name });
        await page.getByRole('button', { name: u.invite.submit }).click();
        await expect(page.getByText(u.invite.created)).toBeVisible();

        const card = page.getByRole('listitem').filter({ hasText: name });
        await card.getByRole('button', { name: u.roles_ui.delete_for.replace('{name}', name) }).click();
        await expect(card.getByRole('alert')).toContainText(u.errors.role_in_use);
        await expect(card).toBeVisible();

        await page.getByRole('button', { name: u.inv.revoke_for.replace('{email}', email) }).click();
        await expect(page.getByRole('row').filter({ hasText: email })).toContainText(u.inv.state_revoked);
        await card.getByRole('button', { name: u.roles_ui.delete_for.replace('{name}', name) }).click();
        await page.getByRole('button', { name: u.roles_ui.delete_confirm_button, exact: true }).click();
        await expect(page.getByRole('listitem').filter({ hasText: name })).toHaveCount(0);
      });

      test('keyboard only: open the form, fill it, toggle a permission with Space and submit with Enter', async ({ page }) => {
        const kbName = `${roleName} kb`;
        await page.goto(url);
        const newBtn = page.getByRole('button', { name: u.roles_ui.new });
        await newBtn.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByLabel(u.roles_ui.name)).toBeVisible();
        await page.getByLabel(u.roles_ui.name).focus();
        await page.keyboard.type(kbName);
        const box = page.getByLabel(u.perm.itsm_ticket_view);
        await box.focus();
        await page.keyboard.press('Space');
        await expect(box).toBeChecked();
        await page.getByLabel(u.roles_ui.name).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('listitem').filter({ hasText: kbName })).toContainText('itsm.ticket.view');
      });
    });
  }
});
