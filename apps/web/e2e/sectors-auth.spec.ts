import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

/**
 * End-to-end audit of the three sectors with real Supabase Auth.
 *
 * Opt-in: needs a running app wired to a Supabase Auth instance with e-mail
 * auto-confirm and the hub_023..031 migrations (see docs/qa/e2e-sectors-local-auth.md).
 * It registers throw-away users, so it must never target production.
 */
const ENABLED = process.env['E2E_SUPABASE_AUTH'] === '1';
const run = Math.random().toString(16).slice(2, 8);

type Industry = 'hotel' | 'real_estate' | 'it_msp';
interface Workspace { page: Page; slug: string; email: string; password: string }

async function onboard(browser: Browser, industry: Industry): Promise<Workspace> {
  const context = await browser.newContext({ locale: 'en' });
  const page = await context.newPage();
  const email = `e2e-${industry}-${run}@example.com`;
  const password = `Pw-${run}-E2e!x`;
  await page.goto('/register');
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=password]').fill(password);
  await page.locator('form button').first().click();
  await page.waitForURL('**/setup', { timeout: 20_000 });
  await page.locator('[name=name]').fill(`E2E ${industry} ${run}`);
  await page.locator('[name=industry]').selectOption(industry);
  await page.locator('form button').first().click();
  await page.waitForURL(/\/app\/[^/]+\/dashboard/, { timeout: 30_000 });
  const slug = new URL(page.url()).pathname.split('/')[2] ?? '';
  return { page, slug, email, password };
}

async function sidebarHrefs(page: Page): Promise<string[]> {
  const hrefs = await page.locator('nav[aria-label] a[href^="/app/"]').evaluateAll(
    (links) => links.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''),
  );
  return [...new Set(hrefs)];
}

test.describe('sectors with Supabase Auth', () => {
  test.skip(!ENABLED, 'Set E2E_SUPABASE_AUTH=1 with a local Supabase Auth (see docs/qa)');
  test.describe.configure({ mode: 'serial' });

  const INDUSTRIES: Industry[] = ['hotel', 'real_estate', 'it_msp'];
  const workspaces = new Map<Industry, Workspace>();

  for (const industry of INDUSTRIES) {
    test(`${industry}: onboarding and every sidebar page renders (no 4xx/5xx)`, async ({ browser }) => {
      const ws = await onboard(browser, industry);
      workspaces.set(industry, ws);
      const hrefs = await sidebarHrefs(ws.page);
      expect(hrefs.length).toBeGreaterThan(5);
      for (const href of hrefs) {
        const response = await ws.page.goto(href);
        expect(response?.status(), href).toBe(200);
        await expect(ws.page.getByRole('heading', { level: 1 }).first(), href).toBeVisible();
      }
    });
  }

  test('documents page renders for every sector (TrpcProvider regression)', async () => {
    for (const industry of INDUSTRIES) {
      const ws = workspaces.get(industry);
      test.skip(!ws, 'onboarding test did not run');
      const response = await ws!.page.goto(`/app/${ws!.slug}/documents`);
      expect(response?.status(), industry).toBe(200);
    }
  });

  test('hotel: room, public booking without double sale, invalid dates', async ({ browser }) => {
    test.setTimeout(90_000);
    const ws = workspaces.get('hotel');
    test.skip(!ws, 'onboarding test did not run');
    const { page, slug } = ws!;
    const submit = (): Promise<void> => page.locator('main form button[type=submit]').first().click();

    await page.goto(`/app/${slug}/hotel/rooms/new`);
    await page.getByLabel('Room name or number').fill('101');
    await page.getByLabel('Room type').fill('double');
    await submit();
    await page.waitForURL((u) => !u.pathname.endsWith('/new'));

    await page.goto(`/app/${slug}/hotel/settings`);
    await page.getByLabel(/pending reservations block/i).selectOption('no');
    await page.getByLabel('Currency code').fill('CHF');
    await submit();
    await expect(page.getByRole('alert').filter({ hasText: /error/i })).toHaveCount(0);

    await page.goto(`/app/${slug}/hotel/settings`);
    await page.getByLabel('Enable the public booking page').check();
    await page.getByLabel(/double · CHF/).fill('150');
    await page.getByRole('button', { name: 'Save' }).nth(1).click();
    await expect(async () => {
      await page.goto(`/app/${slug}/hotel/settings`);
      await expect(page.getByLabel('Enable the public booking page')).toBeChecked();
    }).toPass({ timeout: 10_000 });

    const anon = await (await browser.newContext({ locale: 'en' })).newPage();
    await anon.goto(`/book/${slug}?checkIn=2027-05-10&checkOut=2027-05-12`);
    await expect(anon.locator('main')).toContainText(/CHF\s*300/);
    await anon.getByRole('link', { name: /Choose/ }).first().click();
    const form = anon.locator('#guest-details form');
    await form.getByLabel(/first name/i).first().fill('Walk');
    await form.getByLabel(/last name/i).first().fill('In');
    await form.getByLabel(/email/i).first().fill('walk.in@example.com');
    const boxes = form.locator('input[type=checkbox]');
    for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).check();
    await form.locator('button[type=submit]').click();
    await expect(anon.locator('main')).toContainText(/received|thank|confirm|request|sent/i);

    await page.goto(`/app/${slug}/hotel/reservations`);
    await expect(page.locator('main')).toContainText(/Walk|walk\.in/i);

    // Only one room exists: the same dates must no longer be offered (no double sale).
    await anon.goto(`/book/${slug}?checkIn=2027-05-10&checkOut=2027-05-12`);
    await expect(anon.locator('main')).not.toContainText(/CHF\s*300/);

    await anon.goto(`/book/${slug}?checkIn=2027-06-10&checkOut=2027-06-05`);
    await expect(anon.locator('main')).toContainText(/valid|later/i);
  });

  test('tenant isolation: foreign tenant URLs land in the own workspace; API is closed to anonymous', async ({ browser }) => {
    const hotel = workspaces.get('hotel');
    const msp = workspaces.get('it_msp');
    test.skip(!hotel || !msp, 'onboarding tests did not run');
    // A foreign tenant URL never shows foreign data: the user lands in their own workspace.
    for (const path of ['dashboard', 'hotel/reservations', 'documents']) {
      await msp!.page.goto(`/app/${hotel!.slug}/${path}`);
      expect(new URL(msp!.page.url()).pathname, path).toBe(`/app/${msp!.slug}/dashboard`);
      await expect(msp!.page.locator('body')).not.toContainText(`E2E hotel ${run}`);
    }
    const anon = await (await browser.newContext()).newPage();
    const api = await anon.request.get(`/api/trpc/document.list?input=${encodeURIComponent('{}')}`);
    expect([401, 404]).toContain(api.status());
  });

  test('sign-out ends the session; login works again', async () => {
    const ws = workspaces.get('real_estate');
    test.skip(!ws, 'onboarding test did not run');
    const { page, slug, email, password } = ws!;
    await page.goto(`/app/${slug}/dashboard`);
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await page.waitForURL('**/login**');
    await page.goto(`/app/${slug}/dashboard`);
    await expect(page).toHaveURL(/\/login/);
    await page.locator('[name=email]').fill(email);
    await page.locator('[name=password]').fill(password);
    await page.locator('form button').first().click();
    await page.waitForURL(/\/app\/[^/]+\/dashboard/);
  });
});
