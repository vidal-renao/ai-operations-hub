/**
 * Pure form-values -> tRPC input builders. They reuse the single source of truth of validation
 * (`schemas.ts`, NFR-CRM-02), so the browser rejects exactly what the backend would, and the
 * failures come back as stable keys for `crm.errors.*`. Client-safe (no server imports).
 */
import type { z } from 'zod';
import {
  CreateAccountInput, UpdateAccountInput, CreateContactInput, UpdateContactInput,
  CreateDealInput, UpdateDealInput,
} from './schemas.js';
import { issuesToFieldErrors } from './form-errors.js';
import type { CrmFieldErrors } from './form-errors.js';

export type PayloadResult<T> = { ok: true; data: T } | { ok: false; errors: CrmFieldErrors };

export interface AccountFormValues { name: string; industry: string; website: string; phone: string; notes: string }
export interface ContactFormValues {
  firstName: string; lastName: string; email: string; phone: string; jobTitle: string; accountId: string;
}
export interface DealFormValues {
  title: string; accountId: string; contactId: string; amount: string; currency: string; expectedCloseDate: string;
}

export const ACCOUNT_FIELDS = ['name', 'industry', 'website', 'phone', 'notes'] as const;
export const CONTACT_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'jobTitle', 'accountId'] as const;
export const DEAL_FIELDS = ['title', 'accountId', 'contactId', 'amount', 'currency', 'expectedCloseDate'] as const;

/** Empty / whitespace-only text means "no value". */
const orNull = (v: string): string | null => (v.trim() === '' ? null : v.trim());

/** Empty required text reaches Zod as '' (-> too_small -> "required"), never as undefined. */
function run<S extends z.ZodTypeAny>(schema: S, raw: unknown, fields: readonly string[]): PayloadResult<z.infer<S>> {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data as z.infer<S> };
  return { ok: false, errors: issuesToFieldErrors(parsed.error.issues, fields).fields };
}

export function accountPayload(
  v: AccountFormValues, tenantSlug: string, id?: string,
): PayloadResult<z.infer<typeof CreateAccountInput> | z.infer<typeof UpdateAccountInput>> {
  const raw = {
    tenantSlug, ...(id === undefined ? {} : { id }),
    name: v.name, industry: orNull(v.industry), website: orNull(v.website),
    phone: orNull(v.phone), notes: orNull(v.notes),
  };
  return run(id === undefined ? CreateAccountInput : UpdateAccountInput, raw, ACCOUNT_FIELDS);
}

export function contactPayload(
  v: ContactFormValues, tenantSlug: string, id?: string,
): PayloadResult<z.infer<typeof CreateContactInput> | z.infer<typeof UpdateContactInput>> {
  const raw = {
    tenantSlug, ...(id === undefined ? {} : { id }),
    firstName: v.firstName, lastName: v.lastName, email: orNull(v.email),
    phone: orNull(v.phone), jobTitle: orNull(v.jobTitle), accountId: orNull(v.accountId),
  };
  return run(id === undefined ? CreateContactInput : UpdateContactInput, raw, CONTACT_FIELDS);
}

/** The deal form never sends `stage`: creation defaults to `lead`; stage editing is task 4 (FR-CRM-07). */
export function dealPayload(
  v: DealFormValues, tenantSlug: string, id?: string,
): PayloadResult<z.infer<typeof CreateDealInput> | z.infer<typeof UpdateDealInput>> {
  const raw = {
    tenantSlug, ...(id === undefined ? {} : { id }),
    title: v.title, accountId: v.accountId, contactId: orNull(v.contactId),
    amount: v.amount, currency: v.currency, expectedCloseDate: orNull(v.expectedCloseDate),
  };
  const result = run(id === undefined ? CreateDealInput : UpdateDealInput, raw, DEAL_FIELDS);
  // The amount regex reports '' as malformed; to the user an empty amount is "required".
  if (!result.ok && v.amount.trim() === '') result.errors['amount'] = 'required';
  return result;
}
