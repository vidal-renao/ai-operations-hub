import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { crmAccount, crmContact, crmDeal, CRM_DEAL_STAGES, CRM_DEAL_AMOUNT_MAX } from '../schema/index.js';

const TABLES = [
  ['crm_account', crmAccount],
  ['crm_contact', crmContact],
  ['crm_deal', crmDeal],
] as const;

const migrationSql = readFileSync(
  fileURLToPath(new URL('../../../../supabase/migrations/hub_020_crm_schema.sql', import.meta.url)),
  'utf8',
);

describe('CRM Drizzle schema (spec 0010 §8 task 1)', () => {
  it.each(TABLES)('%s lives in schema hub with tenant_id NOT NULL', (name, table) => {
    const cfg = getTableConfig(table);
    expect(cfg.name).toBe(name);
    expect(cfg.schema).toBe('hub');
    const tenant = cfg.columns.find((c) => c.name === 'tenant_id');
    expect(tenant).toBeDefined();
    expect(tenant?.notNull).toBe(true);
  });

  it('crm_contact has the contract columns, nullable account_id and no owner', () => {
    const cols = getTableConfig(crmContact).columns;
    const names = cols.map((c) => c.name);
    for (const n of ['first_name', 'last_name', 'email', 'phone', 'account_id']) {
      expect(names).toContain(n);
    }
    expect(names).not.toContain('owner_id');
    expect(cols.find((c) => c.name === 'account_id')?.notNull).toBe(false);
    expect(getTableConfig(crmContact).foreignKeys.length).toBeGreaterThanOrEqual(2);
  });

  it('crm_deal has no owner_id (pending T-1053) and amount is numeric(14,2)', () => {
    const cols = getTableConfig(crmDeal).columns;
    expect(cols.map((c) => c.name)).not.toContain('owner_id');
    const amount = cols.find((c) => c.name === 'amount');
    expect(amount?.getSQLType()).toBe('numeric(14, 2)');
    expect(CRM_DEAL_AMOUNT_MAX).toBe('999999999999.99');
  });

  it('crm_deal.stage is a closed enum enforced by CHECK (OQ-003 A)', () => {
    expect([...CRM_DEAL_STAGES]).toEqual(['lead', 'qualified', 'proposal', 'negotiation', 'won', 'lost']);
    const checks = getTableConfig(crmDeal).checks;
    expect(checks.map((c) => c.name)).toContain('crm_deal_stage_check');
    // The migration CHECK must list exactly the same values.
    const m = /crm_deal_stage_check\s+CHECK \(stage IN \(([^)]*)\)\)/.exec(migrationSql);
    expect(m).not.toBeNull();
    const values = (m![1] ?? '').split(',').map((v) => v.trim().replace(/'/g, ''));
    expect(values).toEqual([...CRM_DEAL_STAGES]);
  });
});

describe('CRM migration hub_020 SQL (NFR-CRM-01)', () => {
  it('creates tables only in schema hub (never public)', () => {
    expect(migrationSql).not.toMatch(/\bpublic\./);
    for (const [name] of TABLES) {
      expect(migrationSql).toContain(`CREATE TABLE IF NOT EXISTS hub.${name}`);
    }
  });

  it.each(TABLES)('%s has ENABLE + FORCE RLS and tenant_isolation policy', (name) => {
    expect(migrationSql).toContain(`ALTER TABLE hub.${name} ENABLE ROW LEVEL SECURITY;`);
    expect(migrationSql).toContain(`ALTER TABLE hub.${name} FORCE ROW LEVEL SECURITY;`);
    expect(migrationSql).toContain(`DROP POLICY IF EXISTS tenant_isolation ON hub.${name};`);
    expect(migrationSql).toMatch(new RegExp(`CREATE POLICY tenant_isolation ON hub\\.${name}\\s+USING \\(tenant_id = \\(SELECT current_setting\\('app\\.tenant_id', true\\)\\)::uuid\\)\\s+WITH CHECK \\(tenant_id = \\(SELECT current_setting\\('app\\.tenant_id', true\\)\\)::uuid\\)`));
  });

  it('sets a lock_timeout at the top of the migration', () => {
    expect(migrationSql).toContain("SET LOCAL lock_timeout = '5s';");
  });

  it('indexes crm_deal.contact_id with a partial index (SQL and Drizzle agree)', () => {
    expect(migrationSql).toContain(
      'CREATE INDEX IF NOT EXISTS crm_deal_contact_idx ON hub.crm_deal (contact_id) WHERE contact_id IS NOT NULL;',
    );
    expect(getTableConfig(crmDeal).indexes.map((i) => i.config.name)).toContain('crm_deal_contact_idx');
  });

  it('grants DML on the CRM tables to authenticated', () => {
    expect(migrationSql).toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON hub.crm_account, hub.crm_contact, hub.crm_deal TO authenticated;',
    );
  });

  it('documents PII fields on crm_contact (spec 0010)', () => {
    expect(migrationSql).toMatch(/COMMENT ON TABLE hub\.crm_contact IS '[^']*first_name, last_name, email, phone/);
  });

  it('enforces amount bounds in SQL (OQ-004 A)', () => {
    expect(migrationSql).toContain('amount              numeric(14,2)');
    expect(migrationSql).toContain('amount >= 0 AND amount <= 999999999999.99');
  });
});

// NFR-CRM-01 — cross-tenant isolation against a real database. Requires DATABASE_URL, which is
// not available in this environment: PENDING. Expected body: as tenant A insert a crm_account /
// crm_contact / crm_deal; then inside a transaction with SET LOCAL ROLE authenticated and
// app.tenant_id = tenant B, SELECT/UPDATE/INSERT on tenant A rows must return 0 rows / be rejected.
describe.skip('CRM cross-tenant isolation (NFR-CRM-01) — PENDING: needs DATABASE_URL', () => {
  it.todo('tenant B cannot read crm_account rows of tenant A');
  it.todo('tenant B cannot read crm_contact rows of tenant A');
  it.todo('tenant B cannot read crm_deal rows of tenant A');
  it.todo('tenant B cannot insert a crm_deal with tenant A tenant_id (WITH CHECK)');
});
