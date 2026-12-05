import { z } from 'zod';

/**
 * Single source of truth for CRM validation (spec 0010 NFR-CRM-02).
 * Shared by the tRPC router and (later) the forms.
 */

// Duplicated from @hub/db CRM_DEAL_STAGES on purpose so client forms can import this module
// without pulling the server-only DB package; crm-router.test.ts pins both lists together.
export const DEAL_STAGES = ['lead', 'qualified', 'proposal', 'negotiation', 'won', 'lost'] as const;

const TenantInput = z.object({ tenantSlug: z.string().min(1) });
const Id = z.string().uuid();

const name120 = z.string().trim().min(1).max(120);
/** Optional text: trimmed; empty / whitespace-only collapses to null (clears the field). */
const optionalText = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === '' ? null : v)).nullable().optional();

export const PAGE_SIZE_DEFAULT = 25;
export const PageInput = z.object({
  page:     z.number().int().min(1).max(10_000).default(1),
  pageSize: z.number().int().min(1).max(100).default(PAGE_SIZE_DEFAULT),
});

// ── field schemas ─────────────────────────────────────────────────────────────

export const Email = z.string().trim().max(254).email();
export const Website = z.string().trim().max(2048).url().refine(
  (v) => /^https?:\/\//i.test(v), { message: 'website must be an http(s) URL' },
);
/** numeric(14,2): 0 <= amount <= 999999999999.99, canonical (no leading zeros), at most 2 decimals, no exponent/NaN. */
export const Amount = z.string().trim().regex(
  /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/,
  'amount must be between 0 and 999999999999.99, without leading zeros, with at most 2 decimals',
);
export const Currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'currency must be ISO 4217 (3 letters)');
export const DealStage = z.enum(DEAL_STAGES);
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
  (v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v),
  { message: 'invalid date' },
);

// ── inputs: accounts ──────────────────────────────────────────────────────────

export const ListAccountsInput = TenantInput.merge(PageInput);
export const GetByIdInput = TenantInput.extend({ id: Id });

export const CreateAccountInput = TenantInput.extend({
  name:     z.string().trim().min(1).max(200),
  industry: optionalText(120),
  website:  Website.nullable().optional(),
  phone:    optionalText(40),
  notes:    optionalText(10_000),
});
export const UpdateAccountInput = TenantInput.extend({
  id:       Id,
  name:     z.string().trim().min(1).max(200).optional(),
  industry: optionalText(120),
  website:  Website.nullable().optional(),
  phone:    optionalText(40),
  notes:    optionalText(10_000),
});

// ── inputs: contacts ──────────────────────────────────────────────────────────

export const ListContactsInput = TenantInput.merge(PageInput).extend({
  accountId: Id.optional(),
  search:    z.string().trim().min(1).max(100).optional(),
});
export const CreateContactInput = TenantInput.extend({
  firstName: name120,
  lastName:  name120,
  email:     Email.nullable().optional(),
  phone:     optionalText(40),
  jobTitle:  optionalText(120),
  accountId: Id.nullable().optional(),
});
export const UpdateContactInput = TenantInput.extend({
  id:        Id,
  firstName: name120.optional(),
  lastName:  name120.optional(),
  email:     Email.nullable().optional(),
  phone:     optionalText(40),
  jobTitle:  optionalText(120),
  accountId: Id.nullable().optional(),
});

// ── inputs: deals ─────────────────────────────────────────────────────────────

export const ListDealsInput = TenantInput.merge(PageInput).extend({
  stage:     DealStage.optional(),
  accountId: Id.optional(),
});
export const CreateDealInput = TenantInput.extend({
  title:             z.string().trim().min(1).max(200),
  accountId:         Id,
  contactId:         Id.nullable().optional(),
  stage:             DealStage.default('lead'),
  amount:            Amount.default('0'),
  currency:          Currency,
  expectedCloseDate: IsoDate.nullable().optional(),
});
export const UpdateDealInput = TenantInput.extend({
  id:                Id,
  title:             z.string().trim().min(1).max(200).optional(),
  accountId:         Id.optional(),
  contactId:         Id.nullable().optional(),
  stage:             DealStage.optional(),
  amount:            Amount.optional(),
  currency:          Currency.optional(),
  expectedCloseDate: IsoDate.nullable().optional(),
});

// ── outputs ───────────────────────────────────────────────────────────────────

export const AccountOutput = z.object({
  id: z.string().uuid(), tenantId: z.string().uuid(), name: z.string(),
  industry: z.string().nullable(), website: z.string().nullable(),
  phone: z.string().nullable(), notes: z.string().nullable(),
  createdAt: z.date(), updatedAt: z.date(),
});
export const ContactOutput = z.object({
  id: z.string().uuid(), tenantId: z.string().uuid(),
  firstName: z.string(), lastName: z.string(),
  email: z.string().nullable(), phone: z.string().nullable(), jobTitle: z.string().nullable(),
  accountId: z.string().uuid().nullable(),
  createdAt: z.date(), updatedAt: z.date(),
});
export const DealOutput = z.object({
  id: z.string().uuid(), tenantId: z.string().uuid(), title: z.string(),
  accountId: z.string().uuid(), contactId: z.string().uuid().nullable(),
  stage: DealStage, amount: z.string(), currency: z.string(),
  expectedCloseDate: z.string().nullable(),
  createdAt: z.date(), updatedAt: z.date(),
});

const page = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ items: z.array(item), total: z.number().int().min(0), page: z.number().int(), pageSize: z.number().int() });
export const AccountPageOutput = page(AccountOutput);
export const ContactPageOutput = page(ContactOutput);
export const DealPageOutput = page(DealOutput);
