import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';

const app = 'http://127.0.0.1:3360';
const mail = 'http://127.0.0.1:55624';
const localStorage = 'http://127.0.0.1:55621';
const driver = process.env.HUB_PLAYWRIGHT_MODULE;
if (!driver || process.env.HUB_CRM_REHEARSAL !== '1') throw new Error('Local Playwright module and rehearsal flag required');
function isLocalRehearsal() {
  try {
    const file = parseEnv(readFileSync(new URL('../.env.local', import.meta.url), 'utf8'));
    const get = (key) => process.env[key] ?? file[key];
    const auth = new URL(get('NEXT_PUBLIC_SUPABASE_URL'));
    const runtime = new URL(get('DATABASE_URL'));
    const service = new URL(get('DATABASE_SERVICE_URL'));
    return new URL(get('APP_URL')).origin === app
      && [localStorage, 'http://localhost:55621'].includes(auth.origin)
      && [runtime, service].every((url) =>
        url.hostname === '127.0.0.1' && url.port === '55622' && url.pathname === '/hub_crm_rehearsal')
      && runtime.username === 'hub_crm_runtime' && service.username === 'hub_crm_service';
  } catch {
    return false;
  }
}
if (!isLocalRehearsal()) throw new Error('The Auth and database targets must be the isolated local rehearsal');
const { chromium } = await import(pathToFileURL(resolve(driver)).href);
const browser = await chromium.launch({ executablePath: process.env.HUB_BROWSER_PATH });
const run = randomUUID().slice(0, 8);
let stage = 'startup';

async function confirmation(email) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const inbox = await (await fetch(mail + '/api/v1/messages')).json();
    const message = inbox.messages.find((entry) => entry.To.some((recipient) => recipient.Address === email));
    if (message) {
      const body = await (await fetch(mail + '/api/v1/message/' + encodeURIComponent(message.ID))).json();
      const link = body.HTML.match(/href="([^"]+\/auth\/v1\/verify\?[^"]+)"/i)?.[1];
      if (!link) throw new Error('Expected local confirmation link');
      const url = new URL(link.replaceAll('&amp;', '&'));
      assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.port === '55621', 'Non-local confirmation rejected');
      return url.href;
    }
    await delay(500);
  }
  throw new Error('Mailpit did not receive confirmation');
}

async function submit(page, pathname, fields) {
  await page.goto(app + pathname);
  const form = page.locator('form').filter({ has: page.locator('[name="' + Object.keys(fields)[0] + '"]') });
  for (const [name, value] of Object.entries(fields)) {
    const field = form.locator('[name="' + name + '"]');
    if (name === 'industry') await field.selectOption(value);
    else await field.fill(value);
  }
  await form.locator('button').click();
}

async function onboard(industry) {
  const page = await browser.newPage();
  const email = 'hub-' + industry + '-' + run + '@example.com';
  const password = randomUUID() + '!9a';
  stage = 'register ' + industry;
  await submit(page, '/register', { email, password });
  await page.waitForURL('**/login?notice=verify');
  stage = 'verify PKCE ' + industry;
  const verifierCookie = (await page.context().cookies()).some((cookie) => cookie.name.includes('code-verifier'));
  let callback = false;
  let responseCookies = 0;
  let callbackOriginMatches = false;
  page.on('response', async (response) => {
    if (new URL(response.url()).pathname !== '/auth/callback') return;
    const headers = await response.headersArray();
    responseCookies = headers.filter((header) => header.name.toLowerCase() === 'set-cookie').length;
    const redirect = headers.find((header) => header.name.toLowerCase() === 'location');
    callbackOriginMatches = Boolean(redirect && new URL(redirect.value, app).origin === app);
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin === app && url.pathname === '/auth/callback' && url.searchParams.has('code')) callback = true;
  });
  await page.goto(await confirmation(email));
  const landing = new URL(page.url());
  if (landing.pathname === '/login') {
    const failure = landing.searchParams.get('error');
    const kind = failure === 'configuration' ? 'configuration' : failure === 'callback' ? 'callback' : 'login';
    const sessionCookie = (await page.context().cookies()).some((cookie) => /-auth-token(?:\.\d+)?$/.test(cookie.name));
    throw new Error('Auth ' + kind + ' redirect; code=' + callback + '; verifier=' + verifierCookie + '; set-cookie=' + responseCookies + '; session=' + sessionCookie + '; origin=' + callbackOriginMatches);
  }
  await page.waitForURL('**/setup');
  assert.equal(callback, true, 'PKCE callback did not receive a code');
  stage = 'provision ' + industry;
  const name = 'Synthetic ' + industry + ' ' + run;
  await submit(page, '/setup', { name, industry });
  await page.waitForURL(/\/app\/workspace-[0-9a-f-]+\/dashboard$/);
  await page.getByRole('heading', { name, exact: true }).waitFor();
  const tenantSlug = new URL(page.url()).pathname.split('/')[2];
  return { page, tenantSlug, email, password };
}

async function call(actor, procedure, input = {}, { write = true, error } = {}) {
  const { status, ok, value } = await actor.page.evaluate(async ({ procedure, input, tenantSlug, write }) => {
    const headers = { 'x-tenant-slug': tenantSlug };
    const path = '/api/trpc/' + procedure;
    const body = JSON.stringify({ tenantSlug, ...input });
    const response = write
      ? await fetch(path, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body })
      : await fetch(path + '?input=' + encodeURIComponent(body), { headers });
    return { status: response.status, ok: response.ok, value: await response.json().catch(() => null) };
  }, { procedure, input, tenantSlug: actor.tenantSlug, write });
  const code = value?.error?.data?.code ?? (status === 401 ? 'UNAUTHORIZED' : undefined);
  if (error) {
    assert.equal(code, error, procedure + ' unexpected denial status ' + status);
    return;
  }
  assert.ok(ok && value?.result, procedure + ' failed HTTP ' + status + ' ' + (code ?? ''));
  return value.result.data;
}

async function screen(actor, route, content) {
  const path = '/app/' + actor.tenantSlug + route;
  const response = await actor.page.goto(app + path);
  assert.equal(response?.status(), 200, 'Screen failed: ' + route);
  assert.equal(new URL(actor.page.url()).pathname, path, 'Unexpected navigation for ' + route);
  assert.ok(await actor.page.locator('a[href="' + path + '"]').first().count(), 'Missing navigation: ' + route);
  if (content) await actor.page.getByText(content, { exact: true }).first().waitFor({ timeout: 9000 });
}

function restrictSyntheticOwner(actor) {
  assert.match(actor.tenantSlug, /^workspace-[0-9a-f-]{36}$/);
  const container = 'supabase_db_hub-crm-cutover-lab';
  const ports = execFileSync('docker', ['port', container, '5432/tcp'], { encoding: 'utf8' });
  assert.ok(ports.trim().split('\n').every((binding) => binding.trim().endsWith(':55622')));
  const result = execFileSync('docker', [
    'exec', container, 'psql', '-X', '-qAt', '-U', 'postgres', '-d', 'hub_crm_rehearsal',
    '-v', 'ON_ERROR_STOP=1', '-c', `
      UPDATE hub.role AS role SET permissions = ARRAY['crm.record.view']
      FROM hub.organization AS organization
      WHERE role.tenant_id = organization.id AND role.name = 'Owner' AND role.permissions = ARRAY['*']
        AND organization.slug = '${actor.tenantSlug}' AND organization.name LIKE 'Synthetic % ${run}'
      RETURNING true
    `,
  ], { encoding: 'utf8' });
  assert.equal(result.trim(), 't', 'Expected one synthetic role update');
}

try {
  const msp = await onboard('it_msp');
  const estate = await onboard('real_estate');
  const hotel = await onboard('hotel');
  console.log('PASS registration, email confirmation, PKCE and onboarding in three browser sessions');

  stage = 'common CRM';
  await submit(msp.page, '/app/' + msp.tenantSlug + '/crm/accounts/new', { name: 'Customer ' + run });
  await msp.page.waitForURL(/\/crm\/accounts\/[0-9a-f-]{36}$/);
  const accountId = new URL(msp.page.url()).pathname.split('/').at(-1);
  const account = await call(msp, 'crm.accounts.get', { id: accountId }, { write: false });
  const contact = await call(msp, 'crm.contacts.create', { name: 'Contact ' + run, accountId: account.id });
  const deal = await call(msp, 'crm.deals.create', { title: 'Deal ' + run, accountId: account.id, contactId: contact.id });
  const task = await call(msp, 'crm.tasks.create', { title: 'Task ' + run, dealId: deal.id });
  assert.ok((await call(msp, 'crmActivity.list', { entityType: 'crm_task', entityId: task.id }, { write: false })).length);
  await screen(msp, '/crm/accounts', account.name);
  await screen(msp, '/crm/contacts', contact.name);
  await screen(msp, '/crm/deals', deal.title);
  await screen(msp, '/crm/tasks', task.title);
  await call(hotel, 'crm.accounts.get', { id: account.id }, { write: false, error: 'NOT_FOUND' });
  await call(hotel, 'crm.accounts.get', { tenantSlug: msp.tenantSlug, id: account.id }, { write: false, error: 'FORBIDDEN' });
  const forbidden = await hotel.page.goto(app + '/app/' + msp.tenantSlug + '/crm/accounts');
  const brandedDenial = await hotel.page.getByRole('heading', { name: 'Page not found' }).count();
  assert.ok(forbidden?.status() >= 400 || brandedDenial || !new URL(hotel.page.url()).pathname.includes(msp.tenantSlug), 'Foreign UI route remained visible');
  assert.equal(await hotel.page.getByText(account.name, { exact: true }).count(), 0);
  console.log('PASS common CRM, activity and cross-tenant UI/API denial');

  stage = 'MSP CRM';
  await call(msp, 'mspCrm.settings.setCurrency', { currency: 'CHF' });
  const contract = await call(msp, 'mspCrm.contracts.create', { accountId: account.id, title: 'Contract ' + run, slaMode: 'continuous', responseHighMinutes: 60 });
  const quote = await call(msp, 'mspCrm.quotes.create', { accountId: account.id, title: 'Quote ' + run, expectedCurrency: 'CHF', pricingMode: 'lines', lines: [{ description: 'Support', quantity: '2.5', unitPriceMinor: '120' }] });
  assert.equal(quote.totalMinor, '300');
  const asset = await call(msp, 'mspService.assets.create', { accountId: account.id, name: 'Server ' + run, type: 'server' });
  const ticket = await call(msp, 'itsm.createTicket', { title: 'Ticket ' + run, assetId: asset.id });
  assert.match(ticket.ticketNumber, /^TICK-/);
  await call(msp, 'mspService.tickets.linkContract', { id: ticket.id, contractId: contract.id });
  const maintenance = await call(msp, 'mspService.maintenance.create', { assetId: asset.id, title: 'Maintenance ' + run, scheduledAt: '2030-02-10T10:00:00Z' });
  await screen(msp, '/crm/msp/contracts', contract.title);
  await screen(msp, '/crm/msp/quotes', quote.title);
  await screen(msp, '/crm/msp/assets', asset.name);
  await screen(msp, '/crm/msp/maintenance', maintenance.title);
  await screen(msp, '/itsm/tickets', ticket.title);
  console.log('PASS MSP tickets, contracts, assets, maintenance and exact quotes');

  stage = 'real estate CRM';
  const buyer = await call(estate, 'crm.contacts.create', { name: 'Buyer ' + run });
  await call(estate, 'realEstateCrm.settings.setCurrency', { currency: 'CHF' });
  const property = await call(estate, 'realEstateCrm.properties.create', { title: 'Property ' + run, address: 'Basel', propertyType: 'flat', priceMinor: '500000', expectedCurrency: 'CHF' });
  const prospect = await call(estate, 'realEstateCrm.prospects.create', { contactId: buyer.id, propertyType: 'flat', budgetMaxMinor: '600000', expectedCurrency: 'CHF' });
  assert.ok((await call(estate, 'realEstateCrm.properties.match', { prospectId: prospect.id }, { write: false })).some((item) => item.id === property.id));
  await call(estate, 'realEstateCrm.visits.create', { propertyId: property.id, contactId: buyer.id, startsAt: '2030-02-10T10:00:00Z' });
  const offer = await call(estate, 'realEstateCrm.offers.create', { propertyId: property.id, contactId: buyer.id, amountMinor: '490000', expectedCurrency: 'CHF' });
  const operation = await call(estate, 'realEstateCrm.operations.create', { propertyId: property.id, contactId: buyer.id, offerId: offer.id });
  assert.equal((await call(estate, 'realEstateCrm.operations.get', { id: operation.id }, { write: false })).offerId, offer.id);
  await screen(estate, '/real-estate/properties', property.title);
  for (const part of ['prospects', 'visits', 'offers', 'operations']) await screen(estate, '/real-estate/' + part);
  assert.equal(await estate.page.locator('a[href$="/hotel/reservations"]').count(), 0);
  console.log('PASS properties, prospects, matching, visits, offers and operations');

  stage = 'hotel CRM';
  const visitor = await call(hotel, 'crm.contacts.create', { name: 'Guest ' + run });
  const guest = await call(hotel, 'hotelCrm.guests.create', { contactId: visitor.id });
  await call(hotel, 'hotelCrm.settings.set', { pendingBlocksRoom: true, currency: 'CHF' });
  const room = await call(hotel, 'hotelCrm.rooms.create', { label: 'Room ' + run, roomType: 'Double' });
  const request = await call(hotel, 'hotelCrm.reservations.create', { title: 'Stay ' + run, guestId: guest.id, status: 'request' });
  const dates = { checkIn: '2030-02-10', checkOut: '2030-02-13' };
  await call(hotel, 'hotelCrm.reservations.update', { id: request.id, ...dates, status: 'confirmed', roomId: room.id });
  const pricing = await call(hotel, 'hotelCrm.reservations.quote', { id: request.id, pricingMode: 'nightly', nightlyRateMinor: '15000', expectedCurrency: 'CHF' });
  assert.equal(pricing.totalMinor, '45000');
  await call(hotel, 'hotelCrm.reservations.create', { title: 'Overlap', ...dates, guestId: guest.id, roomId: room.id, status: 'pending' }, { error: 'CONFLICT' });
  await screen(hotel, '/hotel/guests', visitor.name);
  await screen(hotel, '/hotel/rooms', room.label);
  await screen(hotel, '/hotel/reservations', request.title);
  console.log('PASS hotel requests, guests, rooms, reservations, quotes and overlap rejection');

  stage = 'logout and password login';
  await msp.page.goto(app + '/login');
  await msp.page.locator('form button').click();
  await msp.page.locator('input[name="email"]').waitFor();
  await call(msp, 'crm.accounts.get', { id: account.id }, { write: false, error: 'UNAUTHORIZED' });
  await submit(msp.page, '/login', { email: msp.email, password: msp.password });
  await msp.page.waitForURL('**/app/' + msp.tenantSlug + '/dashboard');
  assert.equal((await call(msp, 'crm.accounts.get', { id: account.id }, { write: false })).id, account.id);
  console.log('PASS logout, unauthenticated API rejection and password login');

  stage = 'Storage and CRM document link';
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XlfoAAAAASUVORK5CYII=', 'base64');
  const file = { filename: 'attachment-' + run + '.png', mime: 'image/png', sizeBytes: bytes.length };
  const upload = await call(msp, 'document.createUploadUrl', file);
  const url = new URL(upload.uploadUrl);
  assert.ok([localStorage, 'http://localhost:55621'].includes(url.origin), 'Non-local upload rejected');
  const stored = await msp.page.request.put(url.href, { data: bytes, headers: { 'content-type': file.mime } });
  assert.ok(stored.ok(), 'Storage upload HTTP ' + stored.status());
  const document = await call(msp, 'document.confirmUpload', { ...file, documentId: upload.documentId });
  const link = { targetType: 'deal', targetId: deal.id, documentId: document.id };
  await call(msp, 'crmDocument.attach', link);
  assert.ok((await call(msp, 'crmDocument.list', link, { write: false })).some((item) => item.documentId === document.id));
  console.log('PASS signed local Storage upload and linked CRM document');

  stage = 'sector permissions and navigation';
  for (const [actor, visible, hidden] of [
    [msp, '/crm/msp/contracts', ['/crm/msp/assets', '/crm/msp/maintenance', '/crm/msp/settings']],
    [estate, '/real-estate/properties', ['/real-estate/settings']],
    [hotel, '/hotel/reservations', ['/hotel/settings']],
  ]) {
    restrictSyntheticOwner(actor);
    await screen(actor, visible);
    for (const path of hidden) {
      assert.equal(await actor.page.locator('a[href="/app/' + actor.tenantSlug + path + '"]').count(), 0);
    }
    await call(actor, 'crm.accounts.create', { name: 'Denied' }, { error: 'FORBIDDEN' });
  }
  console.log('PASS sector-specific menus and write denial with read-only permissions');
} catch (error) {
  // Output a stage and known test status only; browser exceptions may include a PKCE code.
  const status = error instanceof Error ? error.message.match(/\b[a-z]+\.[a-z.]+ failed HTTP \d{3}(?: [A-Z_]+)?|\bStorage upload HTTP \d{3}|\bAuth (?:configuration|callback|login) redirect; code=(?:true|false); verifier=(?:true|false); set-cookie=\d+; session=(?:true|false); origin=(?:true|false)/i)?.[0] : undefined;
  const line = error instanceof Error ? error.stack?.match(/e2e-crm-rehearsal\.mjs:(\d+)/)?.[1] : undefined;
  console.error('FAIL ' + stage + (status ? ': ' + status : '') + (line ? ' (test line ' + line + ')' : ''));
  process.exitCode = 1;
} finally {
  await browser.close();
}
