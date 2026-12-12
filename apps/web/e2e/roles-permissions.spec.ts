import { createHash, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import en from '../messages/en.json';

/**
 * Permissions of the role editor UI with REAL sessions (spec 0012, T-0701b task 8).
 * The server under test must run with AUTH_MODE=entra; the sessions are seeded straight into
 * hub.session (no Entra involved), exactly like the router integration test. Real Entra
 * acceptance is NOT covered here (needs the Entra app: Pending).
 *
 * Gate: E2E_AUTH_MODE=entra, E2E_ACCESS_KEY, and DATABASE_URL (the same database the server uses).
 * It seeds its own throw-away tenants and removes them afterwards.
 */
const ACCESS_KEY = process.env['E2E_ACCESS_KEY'];
const DATABASE_URL = process.env['DATABASE_URL'];
const ENABLED = process.env['E2E_AUTH_MODE'] === 'entra' && Boolean(ACCESS_KEY) && Boolean(DATABASE_URL);
const BASE = process.env['E2E_BASE_URL'] ?? 'http://localhost:3000';
const p = en.platform;
const u = p.users;
const R = u.roles_ui;

// Mirrors lib/auth-session-token.ts#hashSessionToken (sha-256 hex); kept local so the spec has no app imports.
const hash = (t: string): string => createHash('sha256').update(t).digest('hex');

test.describe('role editor permissions with real sessions (AUTH_MODE=entra)', () => {
  test.skip(!ENABLED, 'Requires E2E_AUTH_MODE=entra, E2E_ACCESS_KEY and DATABASE_URL of the server under test');
  test.describe.configure({ mode: 'serial' });

  const tag = randomUUID().slice(0, 8);
  const slugA = `re-a-${tag}`;
  const slugB = `re-b-${tag}`;
  const token = { owner: `t-${randomUUID()}`, admin: `t-${randomUUID()}`, viewer: `t-${randomUUID()}`, outsider: `t-${randomUUID()}` };
  type Who = keyof typeof token;
  let sql: ReturnType<typeof postgres>;
  let browser: Browser;

  async function as(who: Who): Promise<BrowserContext> {
    const ctx = await browser.newContext({ locale: 'en', baseURL: BASE, extraHTTPHeaders: { 'x-access-key': ACCESS_KEY ?? '' } });
    await ctx.addCookies([{ name: 'authjs.session-token', value: token[who], url: BASE }]);
    return ctx;
  }
  const url = `/app/${slugA}/admin/users`;
  const card = (page: Page, name: string): Locator => page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
  const editBtn = (name: string): string => R.edit_for.replace('{name}', name);
  const delBtn = (name: string): string => R.delete_for.replace('{name}', name);

  test.beforeAll(async ({ browser: b }) => {
    browser = b;
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('RE A', ${slugA}, 'it'), ('RE B', ${slugB}, 'it') RETURNING id`;
    const A = orgs[0]!.id;
    const B = orgs[1]!.id;
    const role = async (t: string, n: string, perms: string[]): Promise<string> =>
      (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${n}, ${perms}) RETURNING id`)[0]!.id;
    const owner = await role(A, 'Owner', ['*']);
    const admin = await role(A, 'Admin', ['platform.*', 'itsm.*']);
    const viewer = await role(A, 'Viewer', ['itsm.ticket.view']);
    await role(A, 'Finance', ['crm.record.view']);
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

  test('a Viewer sees no role controls; an Owner of another tenant gets 404', async () => {
    const viewer = await (await as('viewer')).newPage();
    await viewer.goto(url);
    await expect(viewer.getByText(u.forbidden)).toBeVisible();
    await expect(viewer.getByRole('button', { name: R.new })).toHaveCount(0);
    await viewer.context().close();

    const outsider = await (await as('outsider')).newPage();
    expect((await outsider.goto(url))?.status()).toBe(404);
    await outsider.context().close();
  });

  test('an Admin cannot touch the Owner role nor a role stronger than their own', async () => {
    const page = await (await as('admin')).newPage();
    await page.goto(url);
    const owner = card(page, 'Owner');
    await expect(owner).toContainText(R.protected);
    await expect(owner.getByRole('button')).toHaveCount(0);
    const finance = card(page, 'Finance');
    await expect(finance).toContainText(R.not_editable);
    await expect(finance.getByRole('button')).toHaveCount(0);
    await expect(card(page, 'Viewer').getByRole('button', { name: editBtn('Viewer') })).toBeVisible();
    await page.context().close();
  });

  test('an Admin cannot grant what they lack: the checkbox is disabled', async () => {
    const page = await (await as('admin')).newPage();
    await page.goto(url);
    await page.getByRole('button', { name: R.new }).click();
    await expect(page.getByLabel(u.perm.crm_record_view)).toBeDisabled();
    await expect(page.getByLabel(u.perm.itsm_ticket_view)).toBeEnabled();
    await page.getByLabel(R.name).fill('Support');
    await page.getByLabel(u.perm.itsm_ticket_view).check();
    await page.getByRole('button', { name: R.create, exact: true }).click();
    await expect(card(page, 'Support')).toContainText('itsm.ticket.view');
    await page.context().close();
  });

  test('self-lockout: an Admin cannot remove platform.* from their own role', async () => {
    const page = await (await as('admin')).newPage();
    await page.goto(url);
    await card(page, 'Admin').getByRole('button', { name: editBtn('Admin') }).click();
    await page.getByLabel(u.perm.platform_all).uncheck();
    await page.getByRole('button', { name: R.save, exact: true }).click();
    await page.getByRole('button', { name: R.confirm, exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: u.errors.summary })).toBeVisible();
    await expect(page.getByText(u.errors.self_lockout)).toBeVisible();
    await page.context().close();
    // still the same in the database: the Admin role keeps platform.*
    const rows = await sql<{ permissions: string[] }[]>`SELECT permissions FROM hub.role WHERE name = 'Admin' AND tenant_id = (SELECT id FROM hub.organization WHERE slug = ${slugA})`;
    expect(rows[0]?.permissions).toContain('platform.*');
  });

  test('a role in use cannot be deleted', async () => {
    const page = await (await as('owner')).newPage();
    await page.goto(url);
    await card(page, 'Viewer').getByRole('button', { name: delBtn('Viewer') }).click();
    await expect(card(page, 'Viewer').getByRole('alert')).toContainText(u.errors.role_in_use);
    await page.context().close();
  });

  test('stale_role: the second editor is told to reload and the first change survives', async () => {
    const a = await (await as('owner')).newPage();
    const b = await (await as('owner')).newPage();
    await a.goto(url);
    await b.goto(url);
    await card(a, 'Finance').getByRole('button', { name: editBtn('Finance') }).click();
    await card(b, 'Finance').getByRole('button', { name: editBtn('Finance') }).click();

    await a.getByLabel(u.perm.itsm_ticket_view).check();
    await a.getByRole('button', { name: R.save, exact: true }).click();
    await expect(card(a, 'Finance')).toContainText('itsm.ticket.view');

    await b.getByLabel(u.perm.docs_all).check();
    await b.getByRole('button', { name: R.save, exact: true }).click();
    await expect(b.getByText(u.errors.stale_role)).toBeVisible();
    await b.getByRole('button', { name: R.reload, exact: true }).click();
    await expect(card(b, 'Finance')).toContainText('itsm.ticket.view');
    await expect(card(b, 'Finance')).not.toContainText('docs.*');
    await a.context().close();
    await b.context().close();
  });
});
