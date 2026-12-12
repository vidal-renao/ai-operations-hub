import { TRPCError } from '@trpc/server';
import { RoleDeniedError, createRole, deleteRole, listRolesWithUsage, updateRole, withTenant } from '@hub/db';
import type { UpdateRoleInput } from '@hub/db';
import { hubConfig } from '@hub/core';
import { router, permissionProcedure } from '../trpc.js';
import { actorOf, resolveTenantId } from './iam-shared.js';
import {
  CreateRoleRequest, DeleteRoleOutput, DeleteRoleRequest, ListRolesInput, RoleListOutput, RoleOutput, UpdateRoleRequest,
} from '../../lib/roles/schemas.js';

/**
 * Role editor (spec 0012, T-0701b task 5). Every procedure needs `platform.users.manage`, enforced by
 * `permissionProcedure` BEFORE the handler. The rules (Owner protected, no escalation, catalog-only
 * permissions, stale version, role in use, self-lockout) live in `@hub/db` (`roles/plan.ts`); this layer
 * maps a denial to a TRPCError carrying a stable reason, never a tenant slug or personal data.
 */
const MANAGE = 'platform.users.manage';
/** Assignable permission keys come from the catalog (`config/rbac.json`), validated at load time. */
const CATALOG_KEYS: readonly string[] = hubConfig.rbac.permissions.map((p) => p.key);

async function mapDenied<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof RoleDeniedError) throw new TRPCError({ code: error.code, message: error.reason });
    throw error;
  }
}

export const rolesRouter = router({
  list: permissionProcedure(MANAGE)
    .input(ListRolesInput).output(RoleListOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listRolesWithUsage(db, tenantId));
    }),

  create: permissionProcedure(MANAGE)
    .input(CreateRoleRequest).output(RoleOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const fields = { name: input.name, permissions: input.permissions };
      return mapDenied(() => withTenant(tenantId, (db) => createRole(db, tenantId, actorOf(ctx), fields, CATALOG_KEYS)));
    }),

  update: permissionProcedure(MANAGE)
    .input(UpdateRoleRequest).output(RoleOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const fields: UpdateRoleInput = {
        version: input.version,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.permissions !== undefined ? { permissions: input.permissions } : {}),
      };
      return mapDenied(() => withTenant(tenantId, (db) => updateRole(db, tenantId, actorOf(ctx), input.roleId, fields, CATALOG_KEYS)));
    }),

  delete: permissionProcedure(MANAGE)
    .input(DeleteRoleRequest).output(DeleteRoleOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      await mapDenied(() => withTenant(tenantId, (db) => deleteRole(db, tenantId, actorOf(ctx), input.roleId)));
      return { id: input.roleId };
    }),
});
