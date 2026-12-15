import type { TenantAccess as Session } from '../authorize';
import { crmActivityRouter } from '@/server/routers/crm-activity';
import { parseCrmPage } from './data';

export async function getCrmActivity(
  session: Session,
  entityType: 'crm_account' | 'crm_contact' | 'crm_deal' | 'crm_task',
  entityId: string,
  rawPage: string | string[] | undefined,
) {
  const page = parseCrmPage(rawPage);
  const caller = crmActivityRouter.createCaller({
    actorId: session.actorId,
    tenantSlug: session.tenantSlug,
    userPermissions: session.permissions,
  });
  const rows = await caller.list({
    tenantSlug: session.tenantSlug, entityType, entityId, offset: page * 20, limit: 21,
  });
  return { page, entries: rows.slice(0, 20), hasNext: rows.length > 20 };
}
