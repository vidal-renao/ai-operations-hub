import { describe, expect, it } from 'vitest';
import { emailDomain, isEmailDomainAllowed } from './email-domain-policy';

describe('email domain policy', () => {
  it('normalizes a valid email domain', () => {
    expect(emailDomain(' User@Example.COM ')).toBe('example.com');
  });

  it('allows every valid email when no allowlist is configured', () => {
    expect(isEmailDomainAllowed('user@other.example', [])).toBe(true);
  });

  it('requires an exact normalized domain when an allowlist exists', () => {
    expect(isEmailDomainAllowed('user@example.com', ['EXAMPLE.COM'])).toBe(true);
    expect(isEmailDomainAllowed('user@sub.example.com', ['example.com'])).toBe(false);
    expect(isEmailDomainAllowed('user@evil.com', ['example.com'])).toBe(false);
  });
});
