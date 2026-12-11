import { describe, expect, it } from 'vitest';
import { decideSignIn } from './auth-signin.js';
import type { SignInStore } from './auth-signin.js';

const TID = '8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b';
const PROVIDER = 'microsoft-entra-id';
const claims = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  iss: `https://login.microsoftonline.com/${TID}/v2.0`, tid: TID, sub: 'sub-1', email: 'Ana@Example.CH', ...over,
});

interface Fake extends SignInStore { linked: { userId: string; providerAccountId: string }[] }
function fake(o: { byAccount?: string; user?: { id: string }; hasIdentity?: boolean; hasMembership?: boolean } = {}): Fake {
  const linked: Fake['linked'] = [];
  return {
    linked,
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
});
