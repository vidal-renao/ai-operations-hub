/**
 * Baseline security header set (FR-HARD-01).
 *
 * Applied globally via `next.config.ts` `headers()` so every response — including
 * error and not-found pages — carries them; there is no per-route way to forget one.
 *
 * The CSP permits exactly what the app uses and nothing else:
 *   - self for scripts/styles/fonts/images;
 *   - 'unsafe-inline' for styles (next/font injects a <style>) and for the small inline
 *     bootstrap/hydration scripts the Next.js App Router streams (no nonce pipeline yet);
 *   - 'unsafe-eval' only in development (React Refresh / Next dev tooling);
 *   - connect to Supabase (the browser SDK uses REST + realtime websockets);
 *   - framing denied, objects denied, base-uri and form-action locked to self.
 *
 * Anthropic is called server-side only, so it never appears in connect-src.
 */

const SUPABASE = 'https://*.supabase.co';
const SUPABASE_WS = 'wss://*.supabase.co';

/** Builds the Content-Security-Policy string. `dev` relaxes script-src for local tooling. */
export function contentSecurityPolicy(dev: boolean): string {
  const scriptSrc = ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    'frame-src': ["'none'"],
    'object-src': ["'none'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'script-src': scriptSrc,
    'connect-src': ["'self'", SUPABASE, SUPABASE_WS],
    'worker-src': ["'self'", 'blob:'],
  };
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');
}

export interface SecurityHeader {
  key: string;
  value: string;
}

/**
 * The full baseline header set. `dev` toggles CSP script-src leniency; HSTS is emitted in
 * every environment (harmless over http, required over https).
 */
export function securityHeaders(dev = process.env.NODE_ENV !== 'production'): SecurityHeader[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(dev) },
    // 2 years, subdomains, preload-eligible.
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    },
    { key: 'X-DNS-Prefetch-Control', value: 'on' },
  ];
}
