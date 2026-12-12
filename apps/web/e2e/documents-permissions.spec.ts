import { createHash, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
import en from '../messages/en.json';

/**
 * Permissions of /documents with REAL sessions (spec 0014, T-0606a task 3).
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
const d = en.documents;

// Mirrors lib/auth-session-token.ts#hashSessionToken (sha-256 hex); kept local so the spec has no app imports.
const hash = (t: string): string => createHash('sha256').update(t).digest('hex');

test.describe('documents page permissions with real sessions (AUTH_MODE=entra)', () => {
  test.skip(!ENABLED, 'Requires E2E_AUTH_MODE=entra, E2E_ACCESS_KEY and DATABASE_URL of the server under test');
  test.describe.configure({ mode: 'serial' });

  const tag = randomUUID().slice(0, 8);
  const slugA = `dc-a-${tag}`;
  const slugB = `dc-b-${tag}`;
  const FILE = `secret-${tag}.pdf`;
  const token = { owner: `t-${randomUUID()}`, reader: `t-${randomUUID()}`, viewer: `t-${randomUUID()}`, outsider: `t-${randomUUID()}` };
  type Who = keyof typeof token;
  let sql: ReturnType<typeof postgres>;
  let browser: Browser;

  async function as(who: Who): Promise<BrowserContext> {
    const ctx = await browser.newContext({ locale: 'en', baseURL: BASE, extraHTTPHeaders: { 'x-access-key': ACCESS_KEY ?? '' } });
    await ctx.addCookies([{ name: 'authjs.session-token', value: token[who], url: BASE }]);
    return ctx;
  }
  const url = `/app/${slugA}/documents`;

  test.beforeAll(async ({ browser: b }) => {
    browser = b;
    sql = postgres(DATABASE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`INSERT INTO hub.organization (name, slug, industry) VALUES ('DC A', ${slugA}, 'it'), ('DC B', ${slugB}, 'it') RETURNING id`;
    const A = orgs[0]!.id;
    const B = orgs[1]!.id;
    const role = async (t: string, n: string, perms: string[]): Promise<string> =>
      (await sql<{ id: string }[]>`INSERT INTO hub.role (tenant_id, name, permissions) VALUES (${t}, ${n}, ${perms}) RETURNING id`)[0]!.id;
    const owner = await role(A, 'Owner', ['*']);
    const reader = await role(A, 'Reader', ['docs.view']);
    const viewer = await role(A, 'Viewer', ['itsm.ticket.view']);
    const ownerB = await role(B, 'Owner', ['*']);
    await sql`INSERT INTO hub.document (tenant_id, filename, mime, size_bytes, storage_key, status, doc_type, extracted)
      VALUES (${A}, ${FILE}, 'application/pdf', 1234, ${`k/${tag}`}, 'failed', 'contract', ${sql.json({ summary: 'confidential summary', entities: [], chunks: 0 })})`;
    const mk = async (who: Who, tenant: string, roleId: string): Promise<void> => {
      const uid = (await sql<{ id: string }[]>`INSERT INTO hub."user" (email, name) VALUES (${`${who}.${tag}@test.local`}, ${`E2E ${who}`}) RETURNING id`)[0]!.id;
      await sql`INSERT INTO hub.membership (tenant_id, user_id, role_id, status) VALUES (${tenant}, ${uid}, ${roleId}, 'active')`;
      await sql`INSERT INTO hub.session (user_id, session_token, expires_at) VALUES (${uid}, ${hash(token[who])}, now() + interval '1 day')`;
    };
    await mk('owner', A, owner);
    await mk('reader', A, reader);
    await mk('viewer', A, viewer);
    await mk('outsider', B, ownerB);
  });

  test.afterAll(async () => {
    await sql`DELETE FROM hub.session WHERE user_id IN (SELECT id FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`})`;
    await sql`DELETE FROM hub.organization WHERE slug IN (${slugA}, ${slugB})`;
    await sql`DELETE FROM hub."user" WHERE email LIKE ${`%.${tag}@test.local`}`;
    await sql.end({ timeout: 5 });
  });

  test('a member without docs.view gets no access and sees no document data', async () => {
    const page = await (await as('viewer')).newPage();
    await page.goto(url);
    await expect(page.getByText(p.documents.forbidden)).toBeVisible();
    await expect(page.getByText(FILE)).toHaveCount(0);
    await expect(page.getByText('confidential summary')).toHaveCount(0);
    await page.context().close();
  });

  test('a member with only docs.view sees the list but no upload panel nor reprocess', async () => {
    const page = await (await as('reader')).newPage();
    const res = await page.goto(url);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: d.title })).toBeVisible();
    await expect(page.getByText(FILE)).toBeVisible();
    await expect(page.getByText(d.upload)).toHaveCount(0);
    await expect(page.getByRole('button', { name: d.reprocess })).toHaveCount(0);
    await page.context().close();
  });

  test('an Owner sees the list, the upload panel and reprocess', async () => {
    const page = await (await as('owner')).newPage();
    expect((await page.goto(url))?.status()).toBe(200);
    await expect(page.getByText(FILE)).toBeVisible();
    await expect(page.getByText(d.upload).first()).toBeVisible();
    await expect(page.getByRole('button', { name: d.reprocess })).toBeVisible();
    await page.context().close();
  });

  test('an Owner of another tenant gets 404', async () => {
    const page = await (await as('outsider')).newPage();
    expect((await page.goto(url))?.status()).toBe(404);
    await page.context().close();
  });
});
