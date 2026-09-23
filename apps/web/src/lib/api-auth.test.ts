import { describe, expect, it } from 'vitest';
import { hasApiScope, hashApiKey } from './api-auth';

describe('API key helpers', () => {
  it('hashes secrets deterministically without retaining plaintext', () => {
    const secret = 'aoh_live_example';
    const digest = hashApiKey(secret);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain(secret);
    expect(hashApiKey(secret)).toBe(digest);
  });

  it('enforces exact scopes while allowing explicit wildcard keys', () => {
    expect(hasApiScope(['tickets:read'], 'tickets:read')).toBe(true);
    expect(hasApiScope(['tickets:read'], 'tickets:write')).toBe(false);
    expect(hasApiScope(['*'], 'search:read')).toBe(true);
  });
});
