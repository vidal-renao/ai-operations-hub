import { describe, expect, it } from 'vitest';
import { isSameOriginMutation } from './request-origin';

describe('isSameOriginMutation', () => {
  it('accepts an exact Origin match', () => {
    const req = new Request('https://app.example.com/api/auth/login', {
      method: 'POST',
      headers: { origin: 'https://app.example.com' },
    });
    expect(isSameOriginMutation(req)).toBe(true);
  });

  it('accepts an exact Referer-origin match when Origin is absent', () => {
    const req = new Request('https://app.example.com/api/auth/login', {
      method: 'POST',
      headers: { referer: 'https://app.example.com/login?next=%2F' },
    });
    expect(isSameOriginMutation(req)).toBe(true);
  });

  it('rejects cross-origin and same-site subdomain requests', () => {
    const evil = new Request('https://app.example.com/api/auth/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(isSameOriginMutation(evil)).toBe(false);
  });

  it('fails closed when browser origin evidence is absent or malformed', () => {
    const missing = new Request('https://app.example.com/api/auth/login', { method: 'POST' });
    const malformed = new Request('https://app.example.com/api/auth/login', {
      method: 'POST',
      headers: { origin: 'not a url' },
    });
    expect(isSameOriginMutation(missing)).toBe(false);
    expect(isSameOriginMutation(malformed)).toBe(false);
  });
});
