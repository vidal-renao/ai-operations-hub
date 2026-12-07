/**
 * Maps tRPC / Zod failures of CRM mutations to localizable form errors (spec 0010 FR-CRM-03 AC2,
 * NFR-CRM-04). Pure and client-safe. The raw server message is NEVER returned or displayed: it is
 * only inspected to recover a field name, and the result carries stable keys that index
 * `crm.errors.*` in the i18n catalog.
 */

/** Stable keys of `crm.errors.<key>` (field-level). */
export const CRM_ERROR_KEYS = [
  'required', 'too_long', 'email', 'url', 'amount', 'currency', 'date', 'reference', 'invalid',
] as const;
export type CrmErrorKey = (typeof CRM_ERROR_KEYS)[number];

/** Form-level errors, indexed as `crm.errors.form_<kind>`. */
export type CrmFormLevelError = 'forbidden' | 'not_found' | 'generic';

export type CrmFieldErrors = Partial<Record<string, CrmErrorKey>>;

export interface CrmFormErrors {
  fields: CrmFieldErrors;
  form?: CrmFormLevelError;
}

/** Structural subset of a Zod issue (the server serializes issues into the BAD_REQUEST message). */
export interface IssueLike {
  code?: unknown;
  path?: unknown;
  validation?: unknown;
}

/** Fields whose error is always the same specific key (unless the value was simply too long). */
const SPECIFIC_KEY: Record<string, CrmErrorKey> = {
  email: 'email',
  website: 'url',
  amount: 'amount',
  currency: 'currency',
  expectedCloseDate: 'date',
};

function keyForIssue(field: string, issue: IssueLike): CrmErrorKey {
  if (issue.code === 'too_big') return 'too_long';
  if (issue.code === 'too_small') return 'required';
  if (field === 'accountId' || field === 'contactId') return 'required';
  const specific = SPECIFIC_KEY[field];
  if (specific !== undefined) {
    // An undefined/empty required value on these fields is "required", not "malformed".
    return issue.code === 'invalid_type' ? 'required' : specific;
  }
  return issue.code === 'invalid_type' ? 'required' : 'invalid';
}

/** Zod issues -> per-field keys (first issue per field wins). `allowed` filters renderable fields. */
export function issuesToFieldErrors(
  issues: readonly IssueLike[],
  allowed: readonly string[],
): { fields: CrmFieldErrors; unmapped: boolean } {
  const fields: CrmFieldErrors = {};
  let unmapped = false;
  for (const issue of issues) {
    const first: unknown = Array.isArray(issue.path) ? issue.path[0] : undefined;
    if (typeof first !== 'string' || !allowed.includes(first)) {
      unmapped = true;
      continue;
    }
    if (fields[first] === undefined) fields[first] = keyForIssue(first, issue);
  }
  return { fields, unmapped };
}

interface ErrorShape {
  message?: unknown;
  cause?: unknown;
  data?: { code?: unknown; cause?: unknown } | null;
}

function causeField(cause: unknown): string | undefined {
  if (typeof cause === 'object' && cause !== null && 'field' in cause) {
    const f = (cause as { field: unknown }).field;
    return typeof f === 'string' ? f : undefined;
  }
  return undefined;
}

const REFERENCE_MESSAGE = /^Invalid reference: (\w+)$/;

function parseIssues(message: string): IssueLike[] | null {
  try {
    const parsed: unknown = JSON.parse(message);
    return Array.isArray(parsed) ? (parsed as IssueLike[]) : null;
  } catch {
    return null;
  }
}

/**
 * @param err      anything thrown by a tRPC mutation (TRPCClientError in the browser).
 * @param allowed  names of the fields the form actually renders.
 */
export function mapMutationError(err: unknown, allowed: readonly string[]): CrmFormErrors {
  const generic: CrmFormErrors = { fields: {}, form: 'generic' };
  if (typeof err !== 'object' || err === null) return generic;
  const e = err as ErrorShape;
  const code = typeof e.data?.code === 'string' ? e.data.code : undefined;
  const message = typeof e.message === 'string' ? e.message : '';

  if (code === 'FORBIDDEN') return { fields: {}, form: 'forbidden' };
  if (code === 'NOT_FOUND') return { fields: {}, form: 'not_found' };
  if (code !== 'BAD_REQUEST') return generic;

  // 1) Reference errors: backend sets cause.field ('accountId' | 'contactId'). The default tRPC
  //    error formatter does not serialize `cause`, so fall back to the stable message format.
  const field = causeField(e.cause) ?? causeField(e.data?.cause) ?? REFERENCE_MESSAGE.exec(message)?.[1];
  if (field !== undefined) {
    return allowed.includes(field) ? { fields: { [field]: 'reference' } } : generic;
  }

  // 2) Zod input validation: the message is the JSON array of issues.
  const issues = parseIssues(message);
  if (issues === null) return generic;
  const { fields, unmapped } = issuesToFieldErrors(issues, allowed);
  if (Object.keys(fields).length === 0) return generic;
  return unmapped ? { fields, form: 'generic' } : { fields };
}
