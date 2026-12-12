import { z } from 'zod';
import { CreateRoleInputSchema, UpdateRoleFieldsSchema } from '@hub/db';

/** Zod schemas of the `roles` router (spec 0012, T-0701b task 5). Inputs are strict; `tenantId` is never exposed. */
const TenantInput = z.object({ tenantSlug: z.string().min(1) }).strict();

export const ListRolesInput = TenantInput;
export const CreateRoleRequest = CreateRoleInputSchema.extend({ tenantSlug: z.string().min(1) });
export const UpdateRoleRequest = UpdateRoleFieldsSchema.extend({ tenantSlug: z.string().min(1), roleId: z.string().uuid() })
  .refine((v) => v.name !== undefined || v.permissions !== undefined, 'nothing to change');
export const DeleteRoleRequest = TenantInput.extend({ roleId: z.string().uuid() });

const RoleFields = {
  id: z.string().uuid(),
  name: z.string(),
  permissions: z.array(z.string()),
  /** `updated_at` as text with microseconds; send it back on update (FR-ROL-10). */
  version: z.string(),
};
export const RoleOutput = z.object(RoleFields);
export const RoleListOutput = z.array(z.object({ ...RoleFields, members: z.number().int(), pendingInvitations: z.number().int() }));
export const DeleteRoleOutput = z.object({ id: z.string().uuid() });
