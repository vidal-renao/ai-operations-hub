import { eq, inArray } from 'drizzle-orm';
import { audit } from '../audit.js';
import { getDb, withTenant } from '../client.js';
import { membership, organization, role, user } from '../schema/index.js';
import type { PlanItem, ProvisionEntry, ProvisionPlan, ProvisionState } from './plan.js';

export const PROVISION_ACTOR = 'script:provision-users';

/** Reads the minimal snapshot needed to plan. Tenant-scoped tables are read inside withTenant. */
export async function loadProvisionState(entries: readonly ProvisionEntry[]): Promise<ProvisionState> {
  const db = getDb();
  const slugs = [...new Set(entries.map((e) => e.tenantSlug))];
  const emails = [...new Set(entries.map((e) => e.email))];

  const tenants = await db.select({ id: organization.id, slug: organization.slug }).from(organization).where(inArray(organization.slug, slugs));
  const users = await db.select({ id: user.id, email: user.email }).from(user).where(inArray(user.email, emails));

  const roles: ProvisionState['roles'] = [];
  const memberships: ProvisionState['memberships'] = [];
  for (const t of tenants) {
    await withTenant(t.id, async (tx) => {
      const r = await tx.select({ id: role.id, tenantId: role.tenantId, name: role.name }).from(role).where(eq(role.tenantId, t.id));
      roles.push(...r);
      const m = await tx
        .select({ tenantId: membership.tenantId, userId: membership.userId, roleId: membership.roleId, status: membership.status })
        .from(membership)
        .where(eq(membership.tenantId, t.id));
      memberships.push(...m);
    });
  }
  return { tenants, roles, users, memberships };
}

type WriteItem = Extract<PlanItem, { kind: 'create_user_and_membership' | 'create_membership' }>;

/**
 * Applies a plan that is `ok`. One transaction per tenant (user + membership + audit entry together);
 * tenants are independent, so a failure in a later tenant leaves earlier ones applied — re-running is
 * safe because already-applied items become no-ops. Throws when the plan is not ok.
 */
export async function applyProvisionPlan(plan: ProvisionPlan): Promise<{ created: number }> {
  if (!plan.ok) throw new Error('Refusing to apply a plan with errors or conflicts.');
  const writes = plan.items.filter((i): i is WriteItem => i.kind === 'create_user_and_membership' || i.kind === 'create_membership');
  const byTenant = new Map<string, WriteItem[]>();
  for (const w of writes) byTenant.set(w.tenantId, [...(byTenant.get(w.tenantId) ?? []), w]);

  for (const [tenantId, items] of byTenant) {
    await withTenant(tenantId, async (tx) => {
      for (const item of items) {
        let userId: string;
        let userCreated = false;
        if (item.kind === 'create_membership') {
          userId = item.userId;
        } else {
          const inserted = await tx.insert(user).values({ email: item.email, name: item.name }).onConflictDoNothing().returning({ id: user.id });
          userCreated = inserted.length > 0;
          const id = inserted[0]?.id ?? (await tx.select({ id: user.id }).from(user).where(eq(user.email, item.email)))[0]?.id;
          if (!id) throw new Error('Could not resolve user id after insert.');
          userId = id;
        }
        const [created] = await tx
          .insert(membership)
          .values({ tenantId, userId, roleId: item.roleId, status: 'active' })
          .onConflictDoNothing()
          .returning({ id: membership.id });
        if (!created) throw new Error('A membership appeared concurrently; re-run the dry run.');
        // No email in the audit payload (PII); the user id identifies the person.
        await audit(tx, {
          tenantId, actorId: PROVISION_ACTOR, action: 'iam.membership.provision',
          entityType: 'membership', entityId: created.id, payload: { userId, roleId: item.roleId, userCreated },
        });
      }
    });
  }
  return { created: writes.length };
}
