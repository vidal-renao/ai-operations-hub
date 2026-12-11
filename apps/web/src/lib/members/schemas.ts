import { z } from 'zod';
import { InviteInputSchema } from '@hub/db';

/** Zod schemas of the `members` router (spec 0011, T-0701 task 5). Inputs are strict. */
const TenantInput = z.object({ tenantSlug: z.string().min(1) }).strict();

export const ListInvitationsInput = TenantInput;
/** email is normalised (trim + lowercase) and `expectedEntraTid` must be a real tenant UUID (never `common`). */
export const InviteInput = InviteInputSchema.extend({ tenantSlug: z.string().min(1) });
export const RevokeInvitationInput = TenantInput.extend({ invitationId: z.string().uuid() });
export const ChangeRoleInput = TenantInput.extend({ membershipId: z.string().uuid(), roleId: z.string().uuid() });
export const MemberActionInput = TenantInput.extend({ membershipId: z.string().uuid() });

/** Provenance fields (invitedBy, acceptedByUserId) and tenantId are deliberately not exposed. */
const InvitationFields = {
  id: z.string().uuid(),
  email: z.string(),
  roleId: z.string().uuid().nullable(),
  status: z.string(),
  expectedEntraTid: z.string().nullable(),
  expiresAt: z.date(),
  createdAt: z.date(),
};
export const InvitationOutput = z.object(InvitationFields);
export const InvitationListItemOutput = z.object({
  ...InvitationFields,
  roleName: z.string().nullable(),
  /** Lazy expiry applied: usable | expired | revoked | accepted. */
  state: z.enum(['usable', 'expired', 'revoked', 'accepted']),
});
export const InvitationListOutput = z.array(InvitationListItemOutput);

export const MemberChangeOutput = z.object({
  membershipId: z.string().uuid(),
  userId: z.string().uuid(),
  roleId: z.string().uuid().nullable(),
  status: z.string(),
});
