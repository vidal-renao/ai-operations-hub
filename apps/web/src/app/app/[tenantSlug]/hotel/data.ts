import { hotelCrmRouter } from '@/server/routers/hotel-crm';
import { getCrmCaller } from '../crm/data';

export async function getHotelCaller(tenantSlug: string, permission = 'crm.record.view') {
  const { session, caller: crm } = await getCrmCaller(tenantSlug, permission);
  const caller = hotelCrmRouter.createCaller({
    actorId: session.actorId,
    tenantSlug: session.tenantSlug,
    userPermissions: session.permissions,
  });
  return { session, caller, crm };
}
