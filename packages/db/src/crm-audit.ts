/**
 * Pure audit-payload builders for CRM entities (spec 0010 FR-CRM-09, NFR-CRM-05).
 * PII of crm_contact (closed list) is NEVER written to audit_log: the literal
 * "[redacted]" is stored instead. Keys are the snake_case column names.
 */

export const REDACTED = '[redacted]';

export type CrmAuditEntity = 'crm_account' | 'crm_contact' | 'crm_deal';
export type AuditScalar = string | number | boolean | null;
export type AuditFields = Readonly<Record<string, AuditScalar>>;

const CONTACT_PII_FIELDS: ReadonlySet<string> = new Set(['first_name', 'last_name', 'email', 'phone']);

function isRedacted(entity: CrmAuditEntity, field: string): boolean {
  return entity === 'crm_contact' && CONTACT_PII_FIELDS.has(field);
}

/** Create payload: every provided non-null field; PII fields hold "[redacted]". */
export function buildCreateAuditPayload(
  entity: CrmAuditEntity,
  fields: AuditFields,
): Record<string, AuditScalar> {
  const out: Record<string, AuditScalar> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === null) continue;
    out[key] = isRedacted(entity, key) ? REDACTED : value;
  }
  return out;
}

/** Update payload: only changed fields as { from, to }; PII from/to are "[redacted]". */
export function buildUpdateAuditPayload(
  entity: CrmAuditEntity,
  before: AuditFields,
  after: AuditFields,
): Record<string, { from: AuditScalar; to: AuditScalar }> {
  const out: Record<string, { from: AuditScalar; to: AuditScalar }> = {};
  for (const key of Object.keys(after)) {
    const from = before[key] ?? null;
    const to = after[key] ?? null;
    if (from === to) continue;
    out[key] = isRedacted(entity, key) ? { from: REDACTED, to: REDACTED } : { from, to };
  }
  return out;
}
