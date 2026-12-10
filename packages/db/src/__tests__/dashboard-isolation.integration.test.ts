/**
 * Dashboard and audit-log tenant scoping against a real database (spec 0006 FR-IMP-06,
 * spec 0010 FR-CRM-12). Runs only when DATABASE_URL is set (disposable database).
 *
 * Fixtures use the service connection; application queries use the RLS runtime connection.
 */
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCrmAccount,
  createCrmDeal,
  createHotelReservation,
  getCrmPipelineMetrics,
  getDashboardMetrics,
  getHotelDashboardMetrics,
  getHotelSettingsForUpdate,
  getHotelWebBooking,
  listAvailableHotelRooms,
  insertAuditEntry,
  listAuditLog,
  withTenant,
} from '../index.js';

const DATABASE_URL = process.env['DATABASE_URL'];
const DATABASE_SERVICE_URL = process.env['DATABASE_SERVICE_URL'];
const describeDb = DATABASE_URL && DATABASE_SERVICE_URL ? describe : describe.skip;

describeDb('dashboard and audit scoping — real database', () => {
  let sql: ReturnType<typeof postgres>;
  let tenantA: string;
  let tenantB: string;

  beforeAll(async () => {
    sql = postgres(DATABASE_SERVICE_URL as string, { max: 2, prepare: false });
    const orgs = await sql<{ id: string }[]>`
      INSERT INTO hub.organization (name, slug, industry)
      VALUES ('dash A', ${`dash-a-${randomUUID()}`}, 'it'),
             ('dash B', ${`dash-b-${randomUUID()}`}, 'it')
      RETURNING id`;
    tenantA = orgs[0]!.id;
    tenantB = orgs[1]!.id;

    const accA = await withTenant(tenantA, (db) => createCrmAccount(db, tenantA, { name: 'A1' }));
    await withTenant(tenantA, (db) => createCrmDeal(db, tenantA, {
      title: 'A deal', accountId: accA.id, stage: 'lead', amount: '100', currency: 'EUR',
    }));
    const accB = await withTenant(tenantB, (db) => createCrmAccount(db, tenantB, { name: 'B1' }));
    await withTenant(tenantB, (db) => createCrmAccount(db, tenantB, { name: 'B2' }));
    await withTenant(tenantB, (db) => createCrmDeal(db, tenantB, {
      title: 'B open', accountId: accB.id, stage: 'negotiation', amount: '500', currency: 'CHF',
    }));
    await withTenant(tenantB, (db) => createCrmDeal(db, tenantB, {
      title: 'B won', accountId: accB.id, stage: 'won', amount: '900', currency: 'CHF',
    }));
    await withTenant(tenantA, (db) => insertAuditEntry(db, {
      tenantId: tenantA, actorId: 'test', action: 'test.a', entityType: 'test', entityId: 'a',
    }));
    await withTenant(tenantB, (db) => insertAuditEntry(db, {
      tenantId: tenantB, actorId: 'test', action: 'test.b', entityType: 'test', entityId: 'b',
    }));
    // Operational data only for tenant B: tenant A's dashboard must not see any of it.
    await sql`INSERT INTO hub.itsm_ticket (tenant_id, title, status, priority, created_by)
              VALUES (${tenantB}, 'B open ticket', 'open', 'high', 'test'),
                     (${tenantB}, 'B closed ticket', 'closed', 'low', 'test')`;
    const [wf] = await sql<{ id: string }[]>`
      INSERT INTO hub.workflow (tenant_id, name, graph) VALUES (${tenantB}, 'B wf', '{}'::jsonb) RETURNING id`;
    await sql`INSERT INTO hub.workflow_run (tenant_id, workflow_id, status)
              VALUES (${tenantB}, ${wf!.id}, 'succeeded'), (${tenantB}, ${wf!.id}, 'failed')`;
    await sql`INSERT INTO hub.ai_cost_ledger (tenant_id, model, total_tokens, estimated_cost_usd, cost_tag)
              VALUES (${tenantB}, 'm', 100, 0.5, 'test')`;
  });

  afterAll(async () => {
    if (!sql) return;
    if (!tenantA || !tenantB) { await sql.end({ timeout: 5 }); return; }
    await sql`DELETE FROM hub.workflow_run WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.workflow WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.ai_cost_ledger WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.itsm_ticket WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.hotel_reservation WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.hotel_guest WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.hotel_room WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.crm_contact WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.crm_deal WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.crm_account WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.audit_log WHERE tenant_id IN (${tenantA}, ${tenantB})`;
    await sql`DELETE FROM hub.organization WHERE id IN (${tenantA}, ${tenantB})`;
    await sql.end({ timeout: 5 });
  });

  it('CRM pipeline counts only the requested tenant', async () => {
    const a = await withTenant(tenantA, (db) => getCrmPipelineMetrics(db, tenantA));
    expect(a).toMatchObject({ openDeals: 1, wonDeals: 0, accounts: 1 });
    expect(a.openAmountByCurrency).toEqual([{ currency: 'EUR', amount: 100 }]);

    const b = await withTenant(tenantB, (db) => getCrmPipelineMetrics(db, tenantB));
    expect(b).toMatchObject({ openDeals: 1, wonDeals: 1, accounts: 2 });
    expect(b.openAmountByCurrency).toEqual([{ currency: 'CHF', amount: 500 }]);
  });

  it('operational metrics are scoped per tenant', async () => {
    const m = await withTenant(tenantA, (db) => getDashboardMetrics(db, tenantA));
    expect(m).toMatchObject({
      totalTickets: 0, activeTickets: 0, workflowTotal: 0, workflowSucceeded: 0,
      workflowFailed: 0, aiCallsMonth: 0, aiSpendMonthUsd: 0,
    });
    const b = await withTenant(tenantB, (db) => getDashboardMetrics(db, tenantB));
    expect(b).toMatchObject({
      totalTickets: 2, activeTickets: 1, workflowTotal: 2, workflowSucceeded: 1,
      workflowFailed: 1, aiCallsMonth: 1, aiSpendMonthUsd: 0.5,
    });
  });

  it('audit log lists only the requested tenant', async () => {
    const a = await withTenant(tenantA, (db) => listAuditLog(db, tenantA, 50));
    expect(a.every((e) => e.tenantId === tenantA)).toBe(true);
    expect(a.map((e) => e.action)).toContain('test.a');
    expect(a.map((e) => e.action)).not.toContain('test.b');
  });

  it('counts hotel operations and upcoming arrivals without exposing another company or cancelled stays', async () => {
    const [contactA, contactB] = await sql<{ id: string }[]>`
      INSERT INTO hub.crm_contact (tenant_id, first_name, last_name, name)
      VALUES (${tenantA}, 'Guest', 'A', 'Guest A'), (${tenantB}, 'Guest', 'B', 'Guest B') RETURNING id`;
    const [guestA, guestB] = await sql<{ id: string }[]>`
      INSERT INTO hub.hotel_guest (tenant_id, contact_id)
      VALUES (${tenantA}, ${contactA!.id}), (${tenantB}, ${contactB!.id}) RETURNING id`;
    await sql`INSERT INTO hub.hotel_room (tenant_id, label, room_type)
      VALUES (${tenantA}, '101', 'Double'), (${tenantB}, '201', 'Double'), (${tenantB}, '202', 'Double')`;
    await sql`INSERT INTO hub.hotel_reservation (tenant_id, guest_id, title, status, check_in, check_out)
      VALUES (${tenantA}, ${guestA!.id}, 'A awaiting reply', 'request', NULL, NULL),
             (${tenantA}, ${guestA!.id}, 'A arriving first', 'pending', current_date + 1, current_date + 2),
             (${tenantA}, ${guestA!.id}, 'A arriving later', 'confirmed', current_date + 2, current_date + 3),
             (${tenantA}, ${guestA!.id}, 'A cancelled', 'cancelled', current_date, current_date + 1),
             (${tenantA}, ${guestA!.id}, 'A departed', 'confirmed', current_date - 2, current_date),
             (${tenantB}, ${guestB!.id}, 'B private reservation', 'confirmed', current_date, current_date + 1)`;

    const dashboard = await withTenant(tenantA, (db) => getHotelDashboardMetrics(db, tenantA));
    expect(dashboard).toMatchObject({ requests: 1, pending: 1, confirmed: 1, rooms: 1 });
    expect(dashboard.arrivals.map(({ title }) => title)).toEqual(['A arriving first', 'A arriving later']);
    expect(dashboard.arrivals[0]?.checkIn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const foreign = await withTenant(tenantB, (db) => getHotelDashboardMetrics(db, tenantB));
    expect(foreign).toMatchObject({ requests: 0, pending: 0, confirmed: 1, rooms: 2 });
    expect(foreign.arrivals.map(({ title }) => title)).toEqual(['B private reservation']);
  });

  it('exposes only the tenant’s available room types and atomically claims the last room', async () => {
    const [room] = await sql<{ id: string }[]>`
      INSERT INTO hub.hotel_room (tenant_id, label, room_type)
      VALUES (${tenantA}, 'Web Room A', 'Studio'), (${tenantB}, 'Web Room B', 'Studio') RETURNING id`;
    const [guest] = await sql<{ id: string }[]>`
      WITH contact AS (
        INSERT INTO hub.crm_contact (tenant_id, first_name, last_name, name)
        VALUES (${tenantA}, 'Booking', 'Test', 'Booking Test') RETURNING id
      )
      INSERT INTO hub.hotel_guest (tenant_id, contact_id)
      SELECT ${tenantA}, id FROM contact RETURNING id`;
    await sql`INSERT INTO hub.hotel_settings (tenant_id, pending_blocks_room, currency) VALUES (${tenantA}, true, 'EUR')`;
    const checkIn = '2090-06-05';
    const checkOut = '2090-06-08';
    const reserve = (key: string) => withTenant(tenantA, async (db) => {
      const settings = await getHotelSettingsForUpdate(db, tenantA);
      const rooms = await listAvailableHotelRooms(db, tenantA, checkIn, checkOut, settings!.pendingBlocksRoom, ['Studio'], true);
      if (!rooms[0]) return null;
      expect(rooms.map(({ id }) => id)).toEqual([room!.id]);
      return createHotelReservation(db, tenantA, {
        status: 'confirmed', roomId: rooms[0].id, requestedRoomType: 'Studio',
        title: 'Booking Test', guestId: guest!.id, checkIn, checkOut,
      }, { key, quote: { pricingMode: 'nightly', currency: 'EUR', nightlyRateMinor: '15000', totalMinor: '45000' } });
    });
    const [first, second] = await Promise.all([reserve(randomUUID()), reserve(randomUUID())]);
    expect([first, second].filter(Boolean)).toHaveLength(1);
    const confirmed = first ?? second;
    if (!confirmed?.webBookingKey) throw new Error('Expected a web booking');
    const key = confirmed.webBookingKey;
    expect(await withTenant(tenantA, (db) => getHotelWebBooking(db, tenantA, key)))
      .toMatchObject({ id: confirmed.id, status: 'confirmed', totalMinor: '45000' });
    expect(await withTenant(tenantB, (db) => getHotelWebBooking(db, tenantB, key))).toBeNull();
    expect(await withTenant(tenantA, (db) => listAvailableHotelRooms(db, tenantA, checkOut, '2090-06-09', true, ['Studio'])))
      .toEqual([{ id: room!.id, roomType: 'Studio' }]);
  });
});
