import { expect, test } from '@playwright/test';
import en from '../messages/en.json';
import es from '../messages/es.json';

/**
 * Invitations UI (spec 0011, T-0701 task 6): invite → sign-in link → list → revoke.
 * Same gate/DB conventions as platform.spec.ts. Real Entra acceptance is NOT covered here.
 */
const TENANT = process.env['E2E_TENANT'] ?? 'novatech-msp';
const ACCESS_KEY = process.env['E2E_ACCESS_KEY'];
const HAS_DB = process.env['E2E_DATABASE'] === '1';
const APP_ALERT = '[role="alert"]:not(#__next-route-announcer__)';
const url = `/app/${TENANT}/admin/users`;

const LOCALES = [{ locale: 'es', p: es.platform }, { locale: 'en', p: en.platform }] as const;

test.describe('invitations UI (need E2E_ACCESS_KEY and database)', () => {
  test.skip(!HAS_DB, 'Requires seeded database: set E2E_DATABASE=1');
  test.skip(!ACCESS_KEY, 'Requires E2E_ACCESS_KEY');
  test.use({ extraHTTPHeaders: ACCESS_KEY ? { 'x-access-key': ACCESS_KEY } : {} });

  for (const { locale, p } of LOCALES) {
    test.describe(`locale ${locale}`, () => {
      test.use({ locale });
      const u = p.users;

      test('empty submit shows field errors and moves focus to the email field', async ({ page }) => {
        await page.goto(url);
        await page.getByRole('button', { name: u.invite.submit }).click();
        await expect(page.getByLabel(u.invite.email)).toBeFocused();
        await expect(page.getByText(u.errors.invalid_email)).toBeVisible();
      });

      test('invite, see it pending with the sign-in link, then revoke', async ({ page }) => {
        const email = `e2e-${locale}-${Date.now()}@example.com`;
        await page.goto(url);
        await page.getByLabel(u.invite.email).fill(email);
        await page.locator('#invite-role').selectOption({ index: 1 });
        await page.getByRole('button', { name: u.invite.submit }).click();

        await expect(page.getByText(u.invite.created)).toBeVisible();
        await expect(page.getByText(/\/login$/)).toBeVisible();
        const row = page.getByRole('row').filter({ hasText: email });
        await expect(row).toContainText(u.inv.state_usable);

        // same email again → already invited, shown on the email field, no raw server text
        await page.getByLabel(u.invite.email).fill(email);
        await page.locator('#invite-role').selectOption({ index: 1 });
        await page.getByRole('button', { name: u.invite.submit }).click();
        await expect(page.getByText(u.errors.already_invited)).toBeVisible();

        await row.getByRole('button', { name: u.inv.revoke_for.replace('{email}', email) }).click();
        await expect(page.getByRole('row').filter({ hasText: email })).toContainText(u.inv.state_revoked);
        await expect(page.getByRole('button', { name: u.inv.revoke_for.replace('{email}', email) })).toHaveCount(0);
      });

      test('member actions: suspension needs confirmation; the last Owner is protected', async ({ page }) => {
        await page.goto(url);
        const suspend = page.getByRole('button', { name: /^(Suspend|Suspender) / }).first();
        await suspend.click();
        const group = page.getByRole('group', { name: u.member.confirm_title });
        await expect(group).toBeVisible();
        await group.getByRole('button', { name: u.member.cancel }).click();
        await expect(group).toHaveCount(0);

        await suspend.click();
        await page.getByRole('group', { name: u.member.confirm_title }).getByRole('button', { name: u.member.confirm }).click();
        await expect(page.getByText(u.errors.last_owner)).toBeVisible();
        // nothing changed: the seeded sole Owner is still active and can still be suspended (button present)
        await expect(page.getByRole('button', { name: /^(Suspend|Suspender) / }).first()).toBeVisible();
      });

      test('keyboard: the invite form is operable without a mouse and confirmation takes focus', async ({ page }) => {
        await page.goto(url);
        await page.locator('#invite-email').focus();
        await page.keyboard.type(`kb-${locale}-${Date.now()}@example.com`);
        await page.keyboard.press('Tab');
        await expect(page.locator('#invite-role')).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Tab'); // tid
        await page.keyboard.press('Tab'); // submit
        await expect(page.getByRole('button', { name: u.invite.submit })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.getByText(u.invite.created)).toBeVisible();

        await page.getByRole('button', { name: /^(Suspend|Suspender) / }).first().focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('button', { name: u.member.confirm })).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name: u.member.cancel })).toBeFocused();
      });

      test('page keeps one h1 and no stray alert text on load', async ({ page }) => {
        await page.goto(url);
        await expect(page.locator('h1')).toHaveCount(1);
        await expect(page.locator(`${APP_ALERT}:not(:empty)`)).toHaveCount(0);
      });
    });
  }

  test('390px viewport: no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(url);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
});
