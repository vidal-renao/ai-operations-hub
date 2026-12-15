import { hasPermission } from '@hub/core';
import { notFound } from 'next/navigation';
import { mspServiceRouter } from '@/server/routers/msp-service';
import { getCrmCaller } from '../data';

export async function getMspServiceCaller(tenantSlug: string, manage = false) {
  const { session, caller: crm } = await getCrmCaller(tenantSlug, manage ? 'crm.record.manage' : 'crm.record.view');
  if (!hasPermission(session.permissions, 'itsm.asset.manage')) notFound();
  const caller = mspServiceRouter.createCaller({
    actorId: session.actorId,
    tenantSlug: session.tenantSlug,
    userPermissions: session.permissions,
  });
  return { session, caller, crm };
}
