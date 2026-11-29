import { mspCrmRouter } from '@/server/routers/msp-crm';
import { getCrmCaller } from '../data';

export async function getMspCaller(tenantSlug: string, permission = 'crm.record.view') {
  const { session, caller: crm } = await getCrmCaller(tenantSlug, permission);
  const caller = mspCrmRouter.createCaller({
    actorId: session.actorId,
    tenantSlug: session.tenantSlug,
    userPermissions: session.permissions,
  });
  return { session, caller, crm };
}
