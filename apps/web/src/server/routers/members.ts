import { TRPCError } from '@trpc/server';
import {
  InvitationDeniedError, changeMember, createInvitation, getOrganizationBySlug, listInvitations, revokeInvitation, withTenant,
} from '@hub/db';
import type { InvitationActor, InviteInput as InviteFields, MemberChangeInput } from '@hub/db';
import { router, permissionProcedure } from '../trpc.js';
import {
  ChangeRoleInput, InvitationListOutput, InvitationOutput, InviteInput, ListInvitationsInput,
  MemberActionInput, MemberChangeOutput, RevokeInvitationInput,
} from '../../lib/members/schemas.js';

/**
 * Users, invitations and member management (spec 0011, T-0701 task 5). Every procedure needs
 * `platform.users.manage`, enforced by `permissionProcedure` BEFORE the handler (and, in
 * AUTH_MODE=entra, against the membership of the tenant named in the input). Privilege rules
 * (no escalation, last Owner, limits) live in `@hub/db` (`invitations/plan.ts`); this layer only
 * maps them to tRPC errors that carry a stable reason and never an email or a tenant slug.
 */
const MANAGE = 'platform.users.manage';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveTenantId(slug: string): Promise<string> {
  const org = await getOrganizationBySlug(slug);
  if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: 'Tenant not found' }); // never echo the slug
  return org.id;
}

/** `demo-user` / `anonymous` are not hub.user ids: they become null so no foreign key is violated. */
function actorOf(ctx: { actorId: string; userPermissions: readonly string[] }): InvitationActor {
  return { userId: UUID.test(ctx.actorId) ? ctx.actorId : null, permissions: ctx.userPermissions };
}

async function mapDenied<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof InvitationDeniedError) throw new TRPCError({ code: error.code, message: error.reason });
    throw error;
  }
}

export const membersRouter = router({
  listInvitations: permissionProcedure(MANAGE)
    .input(ListInvitationsInput).output(InvitationListOutput)
    .query(async ({ input }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return withTenant(tenantId, (db) => listInvitations(db, tenantId));
    }),

  invite: permissionProcedure(MANAGE)
    .input(InviteInput).output(InvitationOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      const invite: InviteFields = {
        email: input.email, roleId: input.roleId,
        ...(input.expectedEntraTid !== undefined ? { expectedEntraTid: input.expectedEntraTid } : {}),
      };
      return mapDenied(() => withTenant(tenantId, (db) => createInvitation(db, tenantId, actorOf(ctx), invite)));
    }),

  revokeInvitation: permissionProcedure(MANAGE)
    .input(RevokeInvitationInput).output(InvitationOutput)
    .mutation(async ({ input, ctx }) => {
      const tenantId = await resolveTenantId(input.tenantSlug);
      return mapDenied(() => withTenant(tenantId, (db) => revokeInvitation(db, tenantId, actorOf(ctx), input.invitationId)));
    }),

  changeRole: permissionProcedure(MANAGE)
    .input(ChangeRoleInput).output(MemberChangeOutput)
    .mutation(({ input, ctx }) => memberChange(ctx, input.tenantSlug, input.membershipId, { type: 'set_role', roleId: input.roleId })),

  suspendMember: permissionProcedure(MANAGE)
    .input(MemberActionInput).output(MemberChangeOutput)
    .mutation(({ input, ctx }) => memberChange(ctx, input.tenantSlug, input.membershipId, { type: 'suspend' })),

  reactivateMember: permissionProcedure(MANAGE)
    .input(MemberActionInput).output(MemberChangeOutput)
    .mutation(({ input, ctx }) => memberChange(ctx, input.tenantSlug, input.membershipId, { type: 'reactivate' })),
});

async function memberChange(
  ctx: { actorId: string; userPermissions: readonly string[] }, tenantSlug: string, membershipId: string, change: MemberChangeInput,
) {
  const tenantId = await resolveTenantId(tenantSlug);
  return mapDenied(() => withTenant(tenantId, (db) => changeMember(db, tenantId, actorOf(ctx), membershipId, change)));
}
