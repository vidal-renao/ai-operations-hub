import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { audit } from '../audit.js';
import type { HubDb } from '../client.js';
import { getDb, withTenant } from '../client.js';
import { invitationState } from '../invitations/plan.js';
import { account } from '../schema/auth.js';
import { invitation, type Invitation } from '../schema/invitation.js';
import { membership } from '../schema/membership.js';
import { role } from '../schema/role.js';
import { user } from '../schema/user.js';

/**
 * Acceptance of invitations at sign-in (spec 0011 FR-INV-05/05b/06, T-0701 task 4). SECURITY-CRITICAL.
 *
 * Runs only after the sign-in has passed the issuer and `AUTH_ALLOWED_ENTRA_TENANTS` checks. For the
 * given email it looks across tenants (read-only) for pending, unexpired invitations whose
 * `expected_entra_tid` is empty or equals the token's tid, then accepts each one in its own tenant
 * transaction: lock the invitation, ensure the user, link the identity, create the membership, close the
 * invitation, audit. Anything that cannot be done safely aborts THAT transaction, so no user, identity
 * or membership is left half-created. It never modifies an existing membership.
 */

export type AcceptBlocked =
  | 'none_found' | 'expired' | 'revoked' | 'tid_mismatch' | 'role_missing' | 'membership_exists' | 'identity_conflict';

export interface AcceptInvitationsInput {
  /** Email claim (or stored hub.user email for an already-linked user). Normalised here. */
  email: string;
  /** Entra directory (`tid`) of the verified token, lowercase. */
  entraTenantId: string;
  provider: string;
  providerAccountId: string;
  now?: Date;
}

export interface AcceptInvitationsResult {
  accepted: number;
  /** Why nothing was accepted; null when at least one invitation was. */
  blocked: AcceptBlocked | null;
}

class AcceptAbort extends Error {
  constructor(readonly reason: Exclude<AcceptBlocked, 'none_found' | 'expired' | 'revoked' | 'tid_mismatch'>) {
    super(reason);
  }
}

type Applicability = { applicable: true } | { applicable: false; blocked: 'expired' | 'revoked' | 'tid_mismatch' };

function classify(inv: Invitation, tid: string, now: Date): Applicability {
  const state = invitationState(inv, now);
  if (state === 'revoked') return { applicable: false, blocked: 'revoked' };
  if (state === 'expired') return { applicable: false, blocked: 'expired' };
  if (state === 'accepted') return { applicable: false, blocked: 'expired' };
  if (inv.expectedEntraTid !== null && inv.expectedEntraTid.toLowerCase() !== tid) return { applicable: false, blocked: 'tid_mismatch' };
  return { applicable: true };
}

async function ensureUser(db: HubDb, email: string): Promise<{ id: string; created: boolean }> {
  const find = async () => (await db.select({ id: user.id }).from(user).where(eq(sql`lower(${user.email})`, email)).limit(1))[0];
  const existing = await find();
  if (existing) return { id: existing.id, created: false };
  const inserted = await db.insert(user).values({ email }).onConflictDoNothing().returning({ id: user.id });
  if (inserted[0]) return { id: inserted[0].id, created: true };
  const raced = await find();
  if (!raced) throw new Error('Could not resolve user after insert.');
  return { id: raced.id, created: false };
}

/** Links the IdP identity to the user, or confirms it is already theirs. Aborts on any conflict. */
async function ensureIdentity(db: HubDb, userId: string, provider: string, providerAccountId: string): Promise<boolean> {
  const owner = (await db.select({ userId: account.userId }).from(account)
    .where(and(eq(account.provider, provider), eq(account.providerAccountId, providerAccountId))).limit(1))[0];
  if (owner) {
    if (owner.userId !== userId) throw new AcceptAbort('identity_conflict');
    return false;
  }
  const other = await db.select({ id: account.id }).from(account).where(eq(account.userId, userId)).limit(1);
  if (other.length > 0) throw new AcceptAbort('identity_conflict');
  const inserted = await db.insert(account).values({ userId, type: 'oidc', provider, providerAccountId }).onConflictDoNothing().returning({ id: account.id });
  if (inserted.length === 0) throw new AcceptAbort('identity_conflict');
  await db.update(user).set({ provider, providerAccountId, updatedAt: new Date() }).where(eq(user.id, userId));
  return true;
}

export async function acceptInvitationsForSignIn(input: AcceptInvitationsInput): Promise<AcceptInvitationsResult> {
  const email = input.email.trim().toLowerCase();
  const tid = input.entraTenantId.toLowerCase();
  const now = input.now ?? new Date();

  // Cross-tenant read, only invitations addressed to this email.
  const candidates = await getDb().select().from(invitation)
    .where(and(eq(invitation.email, email), inArray(invitation.status, ['pending', 'revoked', 'expired'])))
    .orderBy(desc(invitation.createdAt)).limit(50);

  const applicable: Invitation[] = [];
  let firstBlocked: AcceptBlocked | null = null;
  for (const inv of candidates) {
    const c = classify(inv, tid, now);
    if (c.applicable) applicable.push(inv);
    else firstBlocked ??= c.blocked;
  }
  if (applicable.length === 0) return { accepted: 0, blocked: firstBlocked ?? 'none_found' };

  let accepted = 0;
  let blocked: AcceptBlocked | null = null;
  for (const inv of applicable) {
    try {
      const done = await withTenant(inv.tenantId, async (tx) => {
        // Serialise concurrent sign-ins (two tabs): the second waits here and then sees it closed.
        const locked = (await tx.select().from(invitation)
          .where(and(eq(invitation.tenantId, inv.tenantId), eq(invitation.id, inv.id))).for('update'))[0];
        if (!locked) return false;
        // Another tab won the race with THIS identity: the outcome the user wanted already holds.
        if (locked.status === 'accepted' && locked.acceptedByUserId) {
          const mine = await tx.select({ id: account.id }).from(account).where(and(
            eq(account.userId, locked.acceptedByUserId), eq(account.provider, input.provider), eq(account.providerAccountId, input.providerAccountId))).limit(1);
          return mine.length > 0;
        }
        if (classify(locked, tid, now).applicable === false) return false;

        const targetRole = locked.roleId
          ? (await tx.select({ id: role.id }).from(role).where(and(eq(role.tenantId, inv.tenantId), eq(role.id, locked.roleId))))[0]
          : undefined;
        if (!targetRole) throw new AcceptAbort('role_missing');

        const u = await ensureUser(tx, email);
        const linked = await ensureIdentity(tx, u.id, input.provider, input.providerAccountId);

        const existing = await tx.select({ id: membership.id }).from(membership)
          .where(and(eq(membership.tenantId, inv.tenantId), eq(membership.userId, u.id))).limit(1);
        if (existing.length > 0) throw new AcceptAbort('membership_exists');

        await tx.insert(membership).values({ tenantId: inv.tenantId, userId: u.id, roleId: targetRole.id, status: 'active' });
        await tx.update(invitation).set({ status: 'accepted', acceptedByUserId: u.id, updatedAt: now })
          .where(and(eq(invitation.tenantId, inv.tenantId), eq(invitation.id, inv.id)));
        await audit(tx, {
          tenantId: inv.tenantId, actorId: u.id, action: 'iam.invitation.accept', entityType: 'invitation', entityId: inv.id,
          payload: { roleId: targetRole.id, userCreated: u.created, identityLinked: linked },
        });
        return true;
      });
      if (done) accepted += 1;
    } catch (error) {
      if (!(error instanceof AcceptAbort)) throw error;
      blocked ??= error.reason;
      if (error.reason === 'identity_conflict') break; // the identity cannot be attached to this user: stop
    }
  }
  return accepted > 0 ? { accepted, blocked: null } : { accepted: 0, blocked: blocked ?? 'none_found' };
}
