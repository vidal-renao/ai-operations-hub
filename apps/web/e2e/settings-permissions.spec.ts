import { createHash, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
import en from '../messages/en.json';

/**
 * Permissions of the settings UI with REAL sessions (spec 0015, T-0702a task 7). The server under test must
 * run with AUTH_MODE=entra; sessions are seeded straight into hub.session. Gate: E2E_AUTH_MODE=entra,
 * E2E_ACCESS_KEY and DATABASE_URL. Seeds throw-away tenants and removes them afterwards.
 */
const ACCESS_KEY = process.env['E2E_ACCESS_KEY'];
const DATABASE_URL = process.env['DATABASE_URL'];
const ENABLED = process.env['E2E_AUTH_MODE'] === 'entra' && Boolean(ACCESS_KEY) && Boolean(DATABASE_URL);
const BASE = process.env['E2E_BASE_URL'] ?? 'http://localhost:3000';
const s = en.platform.settings;
const e = s.edit;
const hash = (t: string): string => createHash('sha256').update(t).digest('hex');

test.describe('settings permissions with real sessions (AUTH_MODE=entra)', () => {
  test.skip(!ENABLED, 'Requires E2E_AUTH_MODE=entra, E2E_ACCESS_KEY and DATABASE_URL of the server under test');
  test.describe.configure({ mode: 'serial' });

  const tag = randomUUID().slice(0, 8);
  const slugA = `st-a-${tag}`;
  const slugB = `st-b-${tag}`;
  const token = { owner: `t-${randomUUID()}`, admin: `t-${randomUUID()}`, viewer: `t-${randomUUID()}`, outsider: `t-${randomUUID()}` };
  type Who = keyof typeof token;
  let sql: ReturnType<typeof postgres>;
  let browser: Browser;
  const url = `/app/${slugA}/admin/settings`;

  async function as(who: Who): Promise<BrowserContext> {
    const ctx = await browser.newContext({ locale: 'en', baseURL: BASE, extraHTTPHeaders: { 'x-access-key': ACCESS_KEY ?? '' } });
    await ctx.addCookies([{ name: 'authjs.session-token', value: token[who], url: BASE }]);
    return ctx;
  }

  test.beforeAll(async ({ browser: b }) => {
    browser = b;
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('ST A', ${slugA}, 'it'), ('ST B', ${slugB}, 'it') RETURNING id`;
    const A = orgs[0]!.id;
    const B = orgs[1]!.id;
    const role = async (t: string, n: string, perms: string[]): Promise<string> =>
      (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${n}, ${perms}) RETURNING id`)[0]!.id;
    const owner = await role(A, 'Owner', ['*']);
    const admin = await role(A, 'Admin', ['platform.admin']);
    const viewer = await role(A, 'Viewer', ['itsm.ticket.view']);
    const ownerB = await role(B, 'Owner', ['*']);
    const mk = async (who: Who, tenant: string, roleId: string): Promise<void> => {
      const uid = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email, name) VALUES (${`${who}.${tag}@test.local`}, ${`E2E ${who}`}) RETURNING id`)[0]!.id;
      await sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${tenant}, ${uid}, ${roleId}, 'active')`;
      await sql`INSERT INTO hub.session (user_id, session_token, expires_at) VALUES (${uid}, ${hash(token[who])}, now() + interval '1 day')`;
    };
    await mk('owner', A, owner);
    await mk('admin', A, admin);
    await mk('viewer', A, viewer);
    await mk('outsider', B, ownerB);
  });

  test.afterAll(async () => {
    await sql`DELETE FROM hub.session WHERE user_id IN (SELECT id FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`})`;
    await sql`DELETE FROM hub.organization WHERE slug IN (${slugA}, ${slugB})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end({ timeout: 5 });
  });

  test('a Viewer has no access and no form; an Owner of another tenant gets 404', async () => {
    const viewer = await (await as('viewer')).newPage();
    await viewer.goto(url);
    await expect(viewer.getByText(s.forbidden)).toBeVisible();
    await expect(viewer.getByLabel(e.name_label)).toHaveCount(0);
    await viewer.context().close();
    const outsider = await (await as('outsider')).newPage();
    expect((await outsider.goto(url))?.status()).toBe(404);
    await outsider.context().close();
  });

  test('an Admin without platform.users.manage can rename but sees the policy read-only', async () => {
    const page = await (await as('admin')).newPage();
    await page.goto(url);
    await expect(page.getByLabel(e.name_label)).toBeVisible();
    await expect(page.getByLabel(e.ttl_label)).toHaveCount(0);
    await expect(page.getByText(e.policy_readonly)).toBeVisible();
    await expect(page.getByText('Validity 14 days · up to 100 pending')).toBeVisible();
    await page.getByLabel(e.name_label).fill('ST A Renamed');
    await page.getByRole('button', { name: e.save }).click();
    await expect(page.getByText(e.name_saved)).toBeVisible();
    const rows = await sql<{ name: string }[]>`SELECT name FROM hub.organization WHERE slug = ${slugA}`;
    expect(rows[0]?.name).toBe('ST A Renamed');
    await page.context().close();
  });

  test('an Owner edits the invitation policy; it is stored', async () => {
    const page = await (await as('owner')).newPage();
    await page.goto(url);
    await page.getByLabel(e.ttl_label).fill('9');
    await page.getByLabel(e.pending_label).fill('25');
    await page.getByRole('button', { name: e.save }).nth(1).click();
    await expect(page.getByText(e.policy_saved)).toBeVisible();
    const rows = await sql<{ ttl: number; pending: number }[]>`SELECT invitation_ttl_days AS ttl, invitation_max_pending AS pending FROM hub.org_setting WHERE tenant_id = (SELECT id FROM hub.organization WHERE slug = ${slugA})`;
    expect(rows).toEqual([{ ttl: 9, pending: 25 }]);
    await page.context().close();
  });

  test('stale_settings: the second editor is told to reload and the first change survives', async () => {
    const a = await (await as('owner')).newPage();
    const b = await (await as('owner')).newPage();
    await a.goto(url);
    await b.goto(url);
    await a.getByLabel(e.ttl_label).fill('11');
    await a.getByRole('button', { name: e.save }).nth(1).click();
    await expect(a.getByText(e.policy_saved)).toBeVisible();

    await b.getByLabel(e.ttl_label).fill('12');
    await b.getByRole('button', { name: e.save }).nth(1).click();
    await expect(b.getByText(s.errors.stale_settings)).toBeVisible();
    await b.getByRole('button', { name: e.reload, exact: true }).click();
    await expect(b.getByLabel(e.ttl_label)).toHaveValue('11');
    await a.context().close();
    await b.context().close();
  });
});
