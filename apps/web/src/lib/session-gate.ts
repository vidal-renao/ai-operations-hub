const PUBLIC_EXACT_PATHS = new Set([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/auth/callback',
  '/auth/confirm',
  '/api/billing/stripe/webhook',
]);

/**
 * Paths whose own route contract is the authentication boundary (or are intentionally public).
 * Everything else stays behind the Supabase web-session presence gate.
 */
export function bypassSessionGate(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) return true;
  if (pathname.startsWith('/api/auth/')) return true;
  if (pathname.startsWith('/api/cron/')) return true;
  if (pathname.startsWith('/api/health/')) return true;
  if (pathname.startsWith('/api/v1/')) return true;
  return false;
}
