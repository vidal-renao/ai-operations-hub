import { createHash, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
import en from '../messages/en.json';

/**
 * Permissions of the invitation / member UI with REAL sessions (spec 0011, T-0701 task 9).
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

// Mirrors lib/auth-session-token.ts#hashSessionToken (sha-256 hex); kept local so the spec has no app imports.
const hash = (t: string): string => createHash('sha256').update(t).digest('hex');

test.describe('invitation UI permissions with real sessions (AUTH_MODE=entra)', () => {
  test.skip(!ENABLED, 'Requires E2E_AUTH_MODE=entra, E2E_ACCESS_KEY and DATABASE_URL of the server under test');
  test.describe.configure({ mode: 'serial' });

  const tag = randomUUID().slice(0, 8);
  const slugA = `pe-a-${tag}`;
  const slugB = `pe-b-${tag}`;
  const token = { owner: `t-${randomUUID()}`, admin: `t-${randomUUID()}`, viewer: `t-${randomUUID()}`, victim: `t-${randomUUID()}`, outsider: `t-${randomUUID()}` };
  type Who = keyof typeof token;
  let sql: ReturnType<typeof postgres>;
  let browser: Browser;

  async function as(who: Who): Promise<BrowserContext> {
    const ctx = await browser.newContext({ locale: 'en', baseURL: BASE, extraHTTPHeaders: { 'x-access-key': ACCESS_KEY ?? '' } });
    await ctx.addCookies([{ name: 'authjs.session-token', value: token[who], url: BASE }]);
    return ctx;
  }
  const url = `/app/${slugA}/admin/users`;

  test.beforeAll(async ({ browser: b }) => {
    browser = b;
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('PE A', ${slugA}, 'it'), ('PE B', ${slugB}, 'it') RETURNING id`;
    const A = orgs[0]!.id;
    const B = orgs[1]!.id;
    const role = async (t: string, n: string, perms: string[]): Promise<string> =>
      (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${n}, ${perms}) RETURNING id`)[0]!.id;
    const owner = await role(A, 'Owner', ['*']);
    const admin = await role(A, 'Admin', ['platform.*', 'itsm.*']);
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
    await mk('victim', A, viewer);
    await mk('outsider', B, ownerB);
  });

  test.afterAll(async () => {
    await sql`DELETE FROM hub.session WHERE user_id IN (SELECT id FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`})`;
    await sql`DELETE FROM hub.organization WHERE slug IN (${slugA}, ${slugB})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end({ timeout: 5 });
  });

  test('a Viewer sees no access and no management controls', async () => {
    const page = await (await as('viewer')).newPage();
    await page.goto(url);
    await expect(page.getByText(u.forbidden)).toBeVisible();
    await expect(page.locator('#invite-email')).toHaveCount(0);
    await page.context().close();
  });

  test('an Owner of another tenant gets no access to this tenant', async () => {
    const page = await (await as('outsider')).newPage();
    const res = await page.goto(url);
    expect(res?.status()).toBe(404); // the tenant is not revealed to someone who is not a member
    await expect(page.locator('#invite-email')).toHaveCount(0);
    await page.context().close();
  });

  test('an Admin invites a Viewer but cannot grant Owner nor suspend the Owner', async () => {
    const page = await (await as('admin')).newPage();
    await page.goto(url);
    await page.locator('#invite-email').fill(`adm.${tag}@test.local`);
    await page.locator('#invite-role').selectOption({ label: 'Viewer' });
    await page.getByRole('button', { name: u.invite.submit }).click();
    await expect(page.getByText(u.invite.created)).toBeVisible();

    await page.locator('#invite-email').fill(`adm2.${tag}@test.local`);
    await page.locator('#invite-role').selectOption({ label: 'Owner' });
    await page.getByRole('button', { name: u.invite.submit }).click();
    await expect(page.getByText(u.errors.role_exceeds_actor)).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: `adm2.${tag}` })).toHaveCount(0);

    await page.getByRole('button', { name: 'Suspend E2E owner' }).click();
    await page.getByRole('button', { name: u.member.confirm }).click();
    await expect(page.getByText(u.errors.target_exceeds_actor)).toBeVisible();
    await page.context().close();
  });

  test('an Owner suspends a member (access is lost on the next request) and reactivates them', async () => {
    const owner = await (await as('owner')).newPage();
    const victim = await (await as('victim')).newPage();
    await victim.goto(`/app/${slugA}/itsm/tickets`);
    expect((await victim.goto(`/app/${slugA}/itsm/tickets`))?.status()).toBeLessThan(400);

    await owner.goto(url);
    await owner.getByRole('button', { name: 'Suspend E2E victim' }).click();
    await owner.getByRole('button', { name: u.member.confirm }).click();
    await expect(owner.getByRole('row').filter({ hasText: `victim.${tag}` })).toContainText(u.status_suspended);

    const denied = await victim.goto(`/app/${slugA}/itsm/tickets`);
    const blocked = (denied?.status() ?? 200) >= 400 || (await victim.getByText(p.common.no_access).count()) > 0;
    expect(blocked).toBe(true);

    await owner.getByRole('button', { name: 'Reactivate E2E victim' }).click();
    await expect(owner.getByRole('row').filter({ hasText: `victim.${tag}` })).toContainText(u.status_active);
    expect((await victim.goto(`/app/${slugA}/itsm/tickets`))?.status()).toBeLessThan(400);
    await owner.context().close();
    await victim.context().close();
  });

  test('an Owner changes a role and the member keeps the matching access', async () => {
    const page = await (await as('owner')).newPage();
    await page.goto(url);
    await page.getByLabel('Role of E2E victim', { exact: true }).selectOption({ label: 'Admin' });
    await page.getByRole('button', { name: 'Change role of E2E victim' }).click();
    await expect(page.getByText(u.member.role_changed)).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: `victim.${tag}` })).toContainText('Admin');

    const victim = await (await as('victim')).newPage();
    await victim.goto(url);
    await expect(victim.locator('#invite-email')).toBeVisible(); // Admin now holds platform.*
    await victim.context().close();
    await page.context().close();
  });
});
