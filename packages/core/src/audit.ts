// audit() lives in @hub/db (same package as the DB layer it uses).
// Re-exported from @hub/core so callers can import from either package.
export { audit } from '@hub/db';
export type { AuditEntry } from '@hub/db';
