import { describe, it, expect } from 'vitest';
import { deriveGateToken, constantTimeEqual } from './gate';

describe('deriveGateToken', () => {
  it('is deterministic for the same key', async () => {
    const a = await deriveGateToken('super-secret-key');
    const b = await deriveGateToken('super-secret-key');
    expect(a).toBe(b);
  });

  it('differs for different keys', async () => {
    const a = await deriveGateToken('key-one');
    const b = await deriveGateToken('key-two');
    expect(a).not.toBe(b);
  });

  it('produces a 64-char hex SHA-256 HMAC and never leaks the raw key', async () => {
    const token = await deriveGateToken('my-access-key');
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toContain('my-access-key');
  });
});

describe('constantTimeEqual', () => {
  it('true for equal strings', () => {
    expect(constantTimeEqual('abcdef', 'abcdef')).toBe(true);
  });

  it('false for different content of equal length', () => {
    expect(constantTimeEqual('abcdef', 'abcxef')).toBe(false);
  });

  it('false for different lengths', () => {
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
  });

  it('a derived token validates against itself', async () => {
    const token = await deriveGateToken('k');
    expect(constantTimeEqual(token, token)).toBe(true);
  });
});
