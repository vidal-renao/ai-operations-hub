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
  title: string; accountId: string; contactId: string; stage: string; amount: string; currency: string; expectedCloseDate: string;
}

export const ACCOUNT_FIELDS = ['name', 'industry', 'website', 'phone', 'notes'] as const;
export const CONTACT_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'jobTitle', 'accountId'] as const;
export const DEAL_STAGE_FIELDS = ['stage'] as const;
export const DEAL_FIELDS = ['title', 'accountId', 'contactId', 'stage', 'amount', 'currency', 'expectedCloseDate'] as const;

/** Empty / whitespace-only text means "no value". */
const orNull = (v: string): string | null => (v.trim() === '' ? null : v.trim());

/** Empty required text reaches Zod as '' (-> too_small -> "required"), never as undefined. */
function run<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, raw: unknown, fields: readonly string[]): PayloadResult<T> {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data };
  return { ok: false, errors: issuesToFieldErrors(parsed.error.issues, fields).fields };
}

type CreateAccount = z.infer<typeof CreateAccountInput>;
type UpdateAccount = z.infer<typeof UpdateAccountInput>;
type CreateContact = z.infer<typeof CreateContactInput>;
type UpdateContact = z.infer<typeof UpdateContactInput>;
type CreateDeal = z.infer<typeof CreateDealInput>;
type UpdateDeal = z.infer<typeof UpdateDealInput>;

// Separate create / update builders: each returns its exact payload type, so callers feed the
// matching mutation without any `as` narrowing.

function accountRaw(v: AccountFormValues, tenantSlug: string): Record<string, unknown> {
  return {
    tenantSlug, name: v.name, industry: orNull(v.industry), website: orNull(v.website),
    phone: orNull(v.phone), notes: orNull(v.notes),
  };
}
export function createAccountPayload(v: AccountFormValues, tenantSlug: string): PayloadResult<CreateAccount> {
  return run(CreateAccountInput, accountRaw(v, tenantSlug), ACCOUNT_FIELDS);
}
export function updateAccountPayload(v: AccountFormValues, tenantSlug: string, id: string): PayloadResult<UpdateAccount> {
  return run(UpdateAccountInput, { ...accountRaw(v, tenantSlug), id }, ACCOUNT_FIELDS);
}

function contactRaw(v: ContactFormValues, tenantSlug: string): Record<string, unknown> {
  return {
    tenantSlug, firstName: v.firstName, lastName: v.lastName, email: orNull(v.email),
    phone: orNull(v.phone), jobTitle: orNull(v.jobTitle), accountId: orNull(v.accountId),
  };
}
export function createContactPayload(v: ContactFormValues, tenantSlug: string): PayloadResult<CreateContact> {
  return run(CreateContactInput, contactRaw(v, tenantSlug), CONTACT_FIELDS);
}
export function updateContactPayload(v: ContactFormValues, tenantSlug: string, id: string): PayloadResult<UpdateContact> {
  return run(UpdateContactInput, { ...contactRaw(v, tenantSlug), id }, CONTACT_FIELDS);
}

/** Stage is not part of the edit form: it changes through the stage-only control (FR-CRM-07). */
function dealRaw(v: DealFormValues, tenantSlug: string): Record<string, unknown> {
  return {
    tenantSlug, title: v.title, accountId: v.accountId, contactId: orNull(v.contactId),
    amount: v.amount, currency: v.currency, expectedCloseDate: orNull(v.expectedCloseDate),
  };
}
/** An empty amount reaches Zod as '' and is reported as "required"; amounts are never inferred (OQ-004). */
function emptyAmountIsRequired<T>(result: PayloadResult<T>, v: DealFormValues): PayloadResult<T> {
  if (!result.ok && v.amount.trim() === '') result.errors['amount'] = 'required';
  return result;
}
export function createDealPayload(v: DealFormValues, tenantSlug: string): PayloadResult<CreateDeal> {
  const result = run(CreateDealInput, { ...dealRaw(v, tenantSlug), stage: v.stage }, DEAL_FIELDS);
  if (!result.ok && v.stage === '') result.errors['stage'] = 'required';
  return emptyAmountIsRequired(result, v);
}
export function updateDealPayload(v: DealFormValues, tenantSlug: string, id: string): PayloadResult<UpdateDeal> {
  return emptyAmountIsRequired(run(UpdateDealInput, { ...dealRaw(v, tenantSlug), id }, DEAL_FIELDS), v);
}

/** A stage change to the value the deal already has is a no-op and must not be saved nor announced. */
export function isStageUnchanged(selected: string, current: string): boolean {
  return selected === current;
}

/**
 * When the server value (prop) changes under a mounted stage form: keep the "saved" status only if the
 * prop moved to exactly the stage this form just submitted (our own save came back via router.refresh()).
 */
export function shouldKeepSaved(previousPropStage: string, newPropStage: string, submittedStage: string | null): boolean {
  return newPropStage !== previousPropStage && submittedStage !== null && newPropStage === submittedStage;
}

/** Select options with an optional leading empty choice; no `emptyLabel` means no empty option. */
export function withEmptyOption<T extends { value: string; label: string }>(
  options: readonly T[], emptyLabel: string | undefined,
): readonly { value: string; label: string }[] {
  return emptyLabel === undefined ? options : [{ value: '', label: emptyLabel }, ...options];
}

/** Stage-only update (FR-CRM-07): sends exactly `{ tenantSlug, id, stage }`; anything outside the enum is rejected. */
export function dealStagePayload(stage: string, tenantSlug: string, id: string): PayloadResult<UpdateDeal> {
  return run(UpdateDealInput, { tenantSlug, id, stage }, DEAL_STAGE_FIELDS);
}
