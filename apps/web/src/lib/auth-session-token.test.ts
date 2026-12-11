import { describe, expect, it } from 'vitest';
import { hashSessionToken } from './auth-session-token.js';

describe('hashSessionToken (T-1053, decision 6 / R7)', () => {
  it('is deterministic and never returns the plaintext token', () => {
    const token = 'plain-session-token-123';
    const hashed = hashSessionToken(token);
    expect(hashed).toBe(hashSessionToken(token));
    expect(hashed).not.toContain(token);
  });

  it('returns a 64-char lowercase hex SHA-256 digest', () => {
    expect(hashSessionToken('x')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives different digests for different tokens', () => {
    expect(hashSessionToken('a')).not.toBe(hashSessionToken('b'));
  });
});
