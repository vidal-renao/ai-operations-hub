import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  getCrmAccount, getCrmContact, getCrmDeal, getCrmTask,
  getOrganizationBySlug, listCrmActivity, withTenant,
} from '@hub/db';
import { strictPermissionProcedure, router } from '../trpc';

const Input = z.object({
  tenantSlug: z.string().min(1),
  entityType: z.enum(['crm_account', 'crm_contact', 'crm_deal', 'crm_task']),
  entityId: z.string().uuid(),
  limit: z.number().int().min(1).max(100).default(20),
  offset: z.number().int().min(0).default(0),
});

export const crmActivityRouter = router({
  list: strictPermissionProcedure('crm.record.view')
    .input(Input)
    .output(z.array(z.object({
      id: z.string().uuid(),
      action: z.string(),
      actorId: z.string().nullable(),
      createdAt: z.date().transform((date) => date.toISOString()),
    })))
    .query(async ({ input }) => {
      const organization = await getOrganizationBySlug(input.tenantSlug);
      if (!organization?.activeModules.includes('crm')) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'CRM not available' });
      }
      return withTenant(organization.id, async (db) => {
        const record = input.entityType === 'crm_account'
          ? await getCrmAccount(db, organization.id, input.entityId)
          : input.entityType === 'crm_contact'
            ? await getCrmContact(db, organization.id, input.entityId)
            : input.entityType === 'crm_deal'
              ? await getCrmDeal(db, organization.id, input.entityId)
              : await getCrmTask(db, organization.id, input.entityId);
        if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'CRM record not found' });
        return listCrmActivity(db, organization.id, input.entityType, input.entityId, input.limit, input.offset);
      });
    }),
});
