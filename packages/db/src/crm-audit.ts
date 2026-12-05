/**
 * Pure audit-payload builders for CRM entities (spec 0010 FR-CRM-09, NFR-CRM-05).
 * PII of crm_contact (closed list) is NEVER written to audit_log: the literal
 * "[redacted]" is stored instead. Keys are the snake_case column names.
 */

export const REDACTED = '[redacted]';

export type CrmAuditEntity = 'crm_account' | 'crm_contact' | 'crm_deal';
export type AuditScalar = string | number | boolean | null;

export type CrmAccountAuditKey = 'name' | 'industry' | 'website' | 'phone' | 'notes';
export type CrmContactAuditKey = 'first_name' | 'last_name' | 'email' | 'phone' | 'job_title' | 'account_id';
export type CrmDealAuditKey =
  'title' | 'account_id' | 'contact_id' | 'stage' | 'amount' | 'currency' | 'expected_close_date';

/** Allowed audit keys per entity: a misspelt key fails typecheck. */
export interface CrmAuditKeys {
  crm_account: CrmAccountAuditKey;
  crm_contact: CrmContactAuditKey;
  crm_deal: CrmDealAuditKey;
}

/** Complete field map of an entity row (what the router builds). */
export type AuditFieldMap<E extends CrmAuditEntity> = Readonly<Record<CrmAuditKeys[E], AuditScalar>>;
/** Builders accept partial maps (e.g. only the provided fields). */
export type AuditFields<E extends CrmAuditEntity = CrmAuditEntity> =
  Readonly<Partial<Record<CrmAuditKeys[E], AuditScalar>>>;

const CONTACT_PII_FIELDS: ReadonlySet<string> = new Set(['first_name', 'last_name', 'email', 'phone']);

function isRedacted(entity: CrmAuditEntity, field: string): boolean {
  return entity === 'crm_contact' && CONTACT_PII_FIELDS.has(field);
}

/** Create payload: every provided non-null field; PII fields hold "[redacted]". */
export function buildCreateAuditPayload<E extends CrmAuditEntity>(
  entity: E,
  fields: AuditFields<E>,
): Record<string, AuditScalar> {
  const out: Record<string, AuditScalar> = {};
  for (const [key, value] of Object.entries<AuditScalar | undefined>(fields)) {
    if (value === null || value === undefined) continue;
    out[key] = isRedacted(entity, key) ? REDACTED : value;
  }
  return out;
}

/** Update payload: only changed fields as { from, to }; PII from/to are "[redacted]". */
export function buildUpdateAuditPayload<E extends CrmAuditEntity>(
  entity: E,
  before: AuditFields<E>,
  after: AuditFields<E>,
): Record<string, { from: AuditScalar; to: AuditScalar }> {
  const out: Record<string, { from: AuditScalar; to: AuditScalar }> = {};
  const beforeMap: Readonly<Record<string, AuditScalar | undefined>> = before;
  const afterMap: Readonly<Record<string, AuditScalar | undefined>> = after;
  for (const key of Object.keys(afterMap)) {
    const from = beforeMap[key] ?? null;
    const to = afterMap[key] ?? null;
    if (from === to) continue;
    out[key] = isRedacted(entity, key) ? { from: REDACTED, to: REDACTED } : { from, to };
  }
  return out;
}
