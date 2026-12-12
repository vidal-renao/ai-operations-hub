import { z } from 'zod';
import { UpdateInvitationPolicyFieldsSchema, UpdateOrgNameFieldsSchema } from '@hub/db';

/** Zod schemas of the `settings` router (spec 0015, T-0702a task 5). Inputs are strict; `tenantId` is never exposed. */
const TenantInput = z.object({ tenantSlug: z.string().min(1) }).strict();

export const GetSettingsInput = TenantInput;
export const UpdateOrgNameRequest = UpdateOrgNameFieldsSchema.extend({ tenantSlug: z.string().min(1) });
export const UpdateInvitationPolicyRequest = UpdateInvitationPolicyFieldsSchema.extend({ tenantSlug: z.string().min(1) });

export const SettingsOutput = z.object({
  name: z.string(),
  invitationTtlDays: z.number().int(),
  invitationMaxPending: z.number().int(),
  version: z.string(),
});
