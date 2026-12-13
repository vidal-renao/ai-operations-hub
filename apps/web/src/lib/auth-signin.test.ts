import { describe, expect, it } from 'vitest';
import { decideSignIn, LOGIN_PATH, signInCallbackResult } from './auth-signin.js';
import type { AcceptInvitationsResult, SignInDecision, SignInStore } from './auth-signin.js';

const TID = '8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b';
const PROVIDER = 'microsoft-entra-id';
const claims = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  iss: `https://login.microsoftonline.com/${TID}/v2.0`, tid: TID, sub: 'sub-1', email: 'Ana@Example.CH', ...over,
});

interface Fake extends SignInStore {
  linked: { userId: string; providerAccountId: string }[];
  accepts: { email: string; entraTenantId: string }[];
}
function fake(o: {
  byAccount?: string; user?: { id: string }; hasIdentity?: boolean; hasMembership?: boolean;
  userEmail?: string; accept?: AcceptInvitationsResult;
} = {}): Fake {
  const linked: Fake['linked'] = [];
  const accepts: Fake['accepts'] = [];
  return {
    linked,
    accepts,
    findUserEmail: async () => o.userEmail ?? null,
    acceptInvitations: async (i) => {
      accepts.push({ email: i.email, entraTenantId: i.entraTenantId });
      return o.accept ?? { accepted: 0, blocked: 'none_found' };
    },
    findUserIdByAccount: async () => o.byAccount ?? null,
    findUserByEmail: async (email) => (email === 'ana@example.ch' ? (o.user ?? null) : null),
    hasLinkedIdentity: async () => o.hasIdentity ?? false,
    hasActiveMembership: async () => o.hasMembership ?? true,
    linkIdentity: async (i) => { linked.push({ userId: i.userId, providerAccountId: i.providerAccountId }); },
  };
}
const run = (store: SignInStore, c: Record<string, unknown> = claims(), allowed: readonly string[] = [TID]) =>
  decideSignIn({ claims: c, provider: PROVIDER, providerAccountId: 'sub-1', store, allowedTenantIds: allowed });

describe('decideSignIn (OQ-018 option A: pre-existing users only)', () => {
  it('allows an identity that is already linked, without touching anything', async () => {
    const s = fake({ byAccount: 'u1' });
    expect(await run(s)).toEqual({ allow: true, reason: 'linked' });
    expect(s.linked).toEqual([]);
  });

  it('first login: links the identity to the pre-existing user whose email matches (case-insensitive) and who has a membership', async () => {
    const s = fake({ user: { id: 'u1' } });
    expect(await run(s)).toEqual({ allow: true, reason: 'first_link' });
    expect(s.linked).toEqual([{ userId: 'u1', providerAccountId: 'sub-1' }]);
  });

  it('rejects an unknown email: no automatic sign-up', async () => {
    const s = fake();
    expect(await run(s)).toEqual({ allow: false, reason: 'unknown_user' });
    expect(s.linked).toEqual([]);
  });

  it('rejects a pre-existing user without any membership', async () => {
    const s = fake({ user: { id: 'u1' }, hasMembership: false });
    expect(await run(s)).toEqual({ allow: false, reason: 'no_membership' });
    expect(s.linked).toEqual([]);
  });

  it('rejects linking a second identity to a user that is already linked to another one', async () => {
    const s = fake({ user: { id: 'u1' }, hasIdentity: true });
    expect(await run(s)).toEqual({ allow: false, reason: 'already_linked' });
    expect(s.linked).toEqual([]);
  });

  it('rejects a token whose issuer does not match its tid, even for a linked identity', async () => {
    const forged = claims({ iss: 'https://login.microsoftonline.com/11111111-2222-4333-8444-555555555555/v2.0' });
    expect(await run(fake({ byAccount: 'u1' }), forged)).toEqual({ allow: false, reason: 'issuer_tid_mismatch' });
  });

  it('rejects missing claims', async () => {
    expect(await run(fake({ byAccount: 'u1' }), { sub: 'sub-1' })).toEqual({ allow: false, reason: 'missing_claims' });
  });

  it('rejects a first login without an email claim', async () => {
    const noEmail = claims({ email: undefined });
    expect(await run(fake({ user: { id: 'u1' } }), noEmail)).toEqual({ allow: false, reason: 'missing_email' });
  });

  it('rejects an empty provider account id', async () => {
    const r = await decideSignIn({ claims: claims(), provider: PROVIDER, providerAccountId: '', store: fake({ user: { id: 'u1' } }), allowedTenantIds: [TID] });
    expect(r).toEqual({ allow: false, reason: 'missing_claims' });
  });

  describe('Entra tenant allowlist (OQ-020 A)', () => {
    it('rejects a valid token from a tenant that is not allowed, before any lookup or link', async () => {
      const s = fake({ user: { id: 'u1' } });
      expect(await run(s, claims(), ['11111111-2222-4333-8444-555555555555'])).toEqual({ allow: false, reason: 'tenant_not_allowed' });
      expect(s.linked).toEqual([]);
    });

    it('an empty allowlist rejects everyone (fail-closed)', async () => {
      expect(await run(fake({ byAccount: 'u1' }), claims(), [])).toEqual({ allow: false, reason: 'tenant_not_allowed' });
    });

    it('also blocks an already-linked identity whose tenant was removed from the allowlist', async () => {
      expect(await run(fake({ byAccount: 'u1' }), claims(), ['11111111-2222-4333-8444-555555555555'])).toEqual({ allow: false, reason: 'tenant_not_allowed' });
    });

    it('matches the tenant id case-insensitively', async () => {
      expect((await run(fake({ byAccount: 'u1' }), claims({ iss: `https://login.microsoftonline.com/${TID.toUpperCase()}/v2.0`, tid: TID.toUpperCase() }))).allow).toBe(true);
    });

    it('a forged issuer is still reported as an issuer mismatch, not as an allowlist miss', async () => {
      const forged = claims({ iss: 'https://login.microsoftonline.com/11111111-2222-4333-8444-555555555555/v2.0' });
      expect(await run(fake({ byAccount: 'u1' }), forged)).toEqual({ allow: false, reason: 'issuer_tid_mismatch' });
    });
  });

  describe('invitations (spec 0011, FR-INV-05/05b/06)', () => {
    it('unknown user WITH an applicable invitation: signs in (the store creates the user, links and accepts)', async () => {
      const s = fake({ accept: { accepted: 1, blocked: null } });
      expect(await run(s)).toEqual({ allow: true, reason: 'first_link' });
      expect(s.accepts).toEqual([{ email: 'ana@example.ch', entraTenantId: TID }]);
      expect(s.linked).toEqual([]); // linking happens inside the transactional acceptance
    });

    it('existing user without membership but with an invitation: allowed', async () => {
      const s = fake({ user: { id: 'u1' }, hasMembership: false, accept: { accepted: 1, blocked: null } });
      expect(await run(s)).toEqual({ allow: true, reason: 'first_link' });
    });

    it('existing user with a membership still links as before AND receives pending invitations', async () => {
      const s = fake({ user: { id: 'u1' }, accept: { accepted: 1, blocked: null } });
      expect(await run(s)).toEqual({ allow: true, reason: 'first_link' });
      expect(s.linked).toEqual([{ userId: 'u1', providerAccountId: 'sub-1' }]);
      expect(s.accepts).toHaveLength(1);
    });

    it('FR-INV-05b: an already-linked user receives new invitations, matched by the hub.user email (not the claim)', async () => {
      const s = fake({ byAccount: 'u1', userEmail: 'stored@example.ch' });
      expect(await run(s, claims({ email: 'changed@elsewhere.ch' }))).toEqual({ allow: true, reason: 'linked' });
      expect(s.accepts).toEqual([{ email: 'stored@example.ch', entraTenantId: TID }]);
    });

    it('an already-linked user with no stored email is let in without accepting anything', async () => {
      const s = fake({ byAccount: 'u1' });
      expect((await run(s)).allow).toBe(true);
      expect(s.accepts).toEqual([]);
    });

    it('FR-INV-06: reports why an invitation did not apply (no PII)', async () => {
      const cases = [
        ['expired', 'invitation_expired'], ['revoked', 'invitation_revoked'], ['tid_mismatch', 'invitation_tid_mismatch'],
        ['role_missing', 'invitation_unusable'], ['membership_exists', 'invitation_unusable'],
      ] as const;
      for (const [blocked, reason] of cases) {
        expect(await run(fake({ accept: { accepted: 0, blocked } }))).toEqual({ allow: false, reason });
      }
    });

    it('no invitation at all keeps the OQ-018 reasons: unknown_user / no_membership', async () => {
      expect(await run(fake())).toEqual({ allow: false, reason: 'unknown_user' });
      expect(await run(fake({ user: { id: 'u1' }, hasMembership: false }))).toEqual({ allow: false, reason: 'no_membership' });
    });

    it('an identity conflict during acceptance is rejected as already_linked', async () => {
      expect(await run(fake({ accept: { accepted: 0, blocked: 'identity_conflict' } }))).toEqual({ allow: false, reason: 'already_linked' });
    });

    it('a user already linked to ANOTHER identity never reaches the invitation path', async () => {
      const s = fake({ user: { id: 'u1' }, hasIdentity: true, accept: { accepted: 1, blocked: null } });
      expect(await run(s)).toEqual({ allow: false, reason: 'already_linked' });
      expect(s.accepts).toEqual([]);
    });

    it('a token from a tenant that is not allowed never reaches the invitation path', async () => {
      const s = fake({ accept: { accepted: 1, blocked: null } });
      expect(await run(s, claims(), ['11111111-2222-4333-8444-555555555555'])).toEqual({ allow: false, reason: 'tenant_not_allowed' });
      expect(s.accepts).toEqual([]);
    });

    it('a missing email claim never reaches the invitation path', async () => {
      const s = fake({ accept: { accepted: 1, blocked: null } });
      expect(await run(s, claims({ email: undefined }))).toEqual({ allow: false, reason: 'missing_email' });
      expect(s.accepts).toEqual([]);
    });
  });
});

// OQ-040 A: a token without the email claim gets a specific, actionable message instead of AccessDenied.
describe('signInCallbackResult (Auth.js signIn callback value)', () => {
  it('allows the sign-in when the decision allows it', () => {
    expect(signInCallbackResult({ allow: true, reason: 'linked' })).toBe(true);
    expect(signInCallbackResult({ allow: true, reason: 'first_link' })).toBe(true);
  });

  it('redirects a missing email claim to the login page with the MissingEmail code', () => {
    expect(LOGIN_PATH).toBe('/login');
    expect(signInCallbackResult({ allow: false, reason: 'missing_email' })).toBe(`${LOGIN_PATH}?error=MissingEmail`);
  });

  // Exhaustive by construction: a rejection reason added to SignInDecision without an entry here fails typecheck,
  // so it cannot slip past this test with an unintended specific message.
  type GenericReason = Exclude<Extract<SignInDecision, { allow: false }>['reason'], 'missing_email'>;
  const GENERIC_REASONS: Record<GenericReason, true> = {
    missing_claims: true, invalid_tid: true, issuer_tid_mismatch: true, tenant_not_allowed: true, unknown_user: true,
    no_membership: true, already_linked: true, invitation_expired: true, invitation_revoked: true,
    invitation_tid_mismatch: true, invitation_unusable: true,
  };

  it.each(Object.keys(GENERIC_REASONS) as GenericReason[])(
    'keeps every other rejection (%s) as the generic AccessDenied', (reason) => {
      expect(signInCallbackResult({ allow: false, reason })).toBe(false);
    },
  );
});
