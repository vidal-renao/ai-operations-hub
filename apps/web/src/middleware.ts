import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { refreshSupabaseSession } from '@/lib/supabase-middleware';
import { GATE_COOKIE, deriveGateToken, constantTimeEqual } from '@/lib/gate';

/**
 * Verified Supabase sessions enter the application. Data entry points also check membership.
 *
 * Protects every route EXCEPT those excluded by the matcher below:
 *   /api/cron/*   — already authenticated by HMAC (migration 007)
 *   /api/health/* — intentionally public (uptime probe)
 *   /book/*       — public hotel booking, only for hotels that opt in
 *   /gate, /api/gate — the unlock flow itself
 *   /_next, favicon — static assets
 *
 * Without Supabase configuration the legacy gate remains for environment diagnostics.
 * The gate key alone never grants an application identity or company permissions.
 */
export async function middleware(req: NextRequest): Promise<NextResponse> {
  // trim: env values pasted via dashboards/CLI can carry a trailing newline/whitespace
  // (bit us before with CRON_SECRET/ANTHROPIC_API_KEY); a bare token is safe to trim.
  const refreshed = await refreshSupabaseSession(req);
  if (refreshed.authenticated) return refreshed.response;
  const configured = Boolean(process.env['NEXT_PUBLIC_SUPABASE_URL']?.trim() && process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY']?.trim());
  const accessKey = process.env['ACCESS_KEY']?.trim();
  const isApi = req.nextUrl.pathname.startsWith('/api');

  if (!configured && accessKey) {
    const cookie = req.cookies.get(GATE_COOKIE)?.value;
    const header = req.headers.get('x-access-key')?.trim();
    const expected = await deriveGateToken(accessKey);
    const authed =
      (cookie !== undefined && constantTimeEqual(cookie, expected)) ||
      (header !== undefined && constantTimeEqual(header, accessKey));
    if (authed) return refreshed.response;
  }

  const url = req.nextUrl.clone();
  url.pathname = configured ? '/login' : '/gate';
  url.search = `?from=${encodeURIComponent(req.nextUrl.pathname)}`;
  const denied = isApi
    ? NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    : NextResponse.redirect(url);
  for (const cookie of refreshed.response.cookies.getAll()) denied.cookies.set(cookie);
  return denied;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|book(?:/|$)|gate|login|register|setup|auth/callback|api/gate|api/cron|api/health).*)'],
};
