import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../scripts/render-crm-cutover.mjs', import.meta.url));

function render(phase: string) {
  return execFileSync(process.execPath, [script, phase], { encoding: 'utf8' });
}

describe('CRM cutover catalogs', () => {
  it('renders a read-only preview of the structural collision and role checks', () => {
    const sql = render('preflight');
    expect(sql).toMatch(/^BEGIN READ ONLY;/);
    expect(sql).toContain('Unexpected CRM structural relations');
    expect(sql).toContain('hub_crm_runtime');
    for (const table of ['crm_account', 'crm_contact', 'crm_deal', 'msp_maintenance', 'hotel_reservation', 'real_estate_operation']) {
      expect(sql).toContain("'" + table + "'");
    }
    expect(sql).not.toMatch(/\b(create table|alter table|insert into|pg_advisory_xact_lock)\b/i);
  });

  it('runs those same checks before ledger creation in the structural transaction', () => {
    const sql = render('structure');
    expect(sql.indexOf('Unexpected CRM structural relations')).toBeGreaterThan(0);
    expect(sql.indexOf('Unexpected CRM structural relations')).toBeLessThan(sql.indexOf('CREATE TABLE hub.crm_delivery_migration'));
    expect(sql).toContain('pg_advisory_xact_lock');
    expect(sql).not.toContain('022_demo_legal_to_real_estate.sql');
  });

  it('keeps the demo separate and checks the exact structural ledger', () => {
    const sql = render('demo');
    expect(sql).toContain('Demo conversion requires the exact structural migration ledger');
    expect(sql).toContain('022_demo_legal_to_real_estate.sql');
    expect(sql).not.toContain('CREATE TABLE hub.crm_account');
  });
});
