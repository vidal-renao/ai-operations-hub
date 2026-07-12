import { describe, it, expect } from 'vitest';
import { securityHeaders, contentSecurityPolicy } from './security-headers';

describe('security headers contract (FR-HARD-01 / NFR-HARD-01)', () => {
  const headers = securityHeaders(false);
  const byKey = (k: string) => headers.find((h) => h.key.toLowerCase() === k.toLowerCase())?.value;

  it('emits every baseline header family', () => {
    for (const key of [
      'Content-Security-Policy',
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]) {
      expect(byKey(key), `${key} must be present`).toBeTruthy();
    }
  });

  it('pins the static protections', () => {
    expect(byKey('X-Content-Type-Options')).toBe('nosniff');
    expect(byKey('X-Frame-Options')).toBe('DENY');
    expect(byKey('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(byKey('Strict-Transport-Security')).toContain('max-age=63072000');
    expect(byKey('Strict-Transport-Security')).toContain('includeSubDomains');
    expect(byKey('Permissions-Policy')).toContain('geolocation=()');
    expect(byKey('Permissions-Policy')).toContain('camera=()');
  });

  it('CSP locks down framing, objects, base-uri and form-action', () => {
    const csp = byKey('Content-Security-Policy') ?? '';
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("default-src 'self'");
  });

  it('CSP allows Supabase REST + realtime but not arbitrary hosts', () => {
    const csp = contentSecurityPolicy(false);
    expect(csp).toContain('https://*.supabase.co');
    expect(csp).toContain('wss://*.supabase.co');
    // connect-src must not be a wildcard.
    expect(csp).not.toContain("connect-src *");
  });

  it("does not permit 'unsafe-eval' in production, but allows it in dev tooling", () => {
    expect(contentSecurityPolicy(false)).not.toContain("'unsafe-eval'");
    expect(contentSecurityPolicy(true)).toContain("'unsafe-eval'");
  });
});
