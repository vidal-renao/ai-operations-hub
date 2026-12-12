import { TRPCError } from '@trpc/server';
import { SettingsDeniedError, getOrgSettings, updateInvitationPolicy, updateOrgName, withTenant } from '@hub/db';
import { router, permissionProcedure } from '../trpc.js';
import { actorOf, resolveTenantId } from './iam-shared.js';
import {
  GetSettingsInput, SettingsOutput, UpdateInvitationPolicyRequest, UpdateOrgNameRequest,
} from '../../lib/settings/schemas.js';

/**
 * Organisation settings (spec 0015, T-0702a). `permissionProcedure('platform.admin')` runs BEFORE the handler;
 * the invitation policy additionally needs `platform.users.manage`, enforced by the planner in `@hub/db`
 * (OQ-037 A). Denials become a TRPCError carrying a stable reason, never a tenant slug or personal data.
 */
const ADMIN = 'platform.admin';

async function mapDenied<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof SettingsDeniedError) throw new TRPCError({ code: error.code, message: error.reason });
    throw error;
  }
}

export const settingsRouter = router({
  get: permissionProcedure(ADMIN)
    .input(GetSettingsInput).output(SettingsOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return mapDenied(() => withTenant(tenantId, (db) => getOrgSettings(db, tenantId)));
    }),

  updateName: permissionProcedure(ADMIN)
    .input(UpdateOrgNameRequest).output(SettingsOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return mapDenied(() => withTenant(tenantId, (db) =>
        updateOrgName(db, tenantId, actorOf(ctx), { name: input.name, expectedName: input.expectedName })));
    }),

  updateInvitationPolicy: permissionProcedure(ADMIN)
    .input(UpdateInvitationPolicyRequest).output(SettingsOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return mapDenied(() => withTenant(tenantId, (db) =>
        updateInvitationPolicy(db, tenantId, actorOf(ctx), { ttlDays: input.ttlDays, maxPending: input.maxPending, version: input.version })));
    }),
});
