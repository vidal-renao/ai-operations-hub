import { TRPCError } from '@trpc/server';
import { getOrganizationBySlug } from '@hub/db';

/** Helpers shared by the `members` and `roles` routers (spec 0011 / 0012). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveTenantId(slug: string): Promise<string> {
  const org = await getOrganizationBySlug(slug);
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: 'Tenant not found' }); // never echo the slug
  return org.id;
}

/** `demo-user` / `anonymous` are not hub.user ids: they become null so no foreign key is violated. */
export function actorOf(ctx: { actorId: string; userPermissions: readonly string[] }): { userId: string | null; permissions: readonly string[] } {
  return { userId: UUID.test(ctx.actorId) ? ctx.actorId : null, permissions: ctx.userPermissions };
}
