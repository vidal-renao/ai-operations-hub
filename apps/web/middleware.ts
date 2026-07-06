import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { GATE_COOKIE, deriveGateToken, constantTimeEqual } from '@/lib/gate';

/**
 * Access gate (demo-mode protection until SSO / T-0105).
 *
 * Protects every route EXCEPT those excluded by the matcher below:
 *   /api/cron/*   — already authenticated by HMAC (migration 007)
 *   /api/health/* — intentionally public (uptime probe)
 *   /gate, /api/gate — the unlock flow itself
 *   /_next, favicon — static assets
 *
 * Fails CLOSED: if ACCESS_KEY is unset every protected route is denied, so a
 * misconfiguration can never silently drop the protection.
 */
export async function middleware(req: NextRequest): Promise<NextResponse> {
  const accessKey = process.env['ACCESS_KEY'];
  const isApi = req.nextUrl.pathname.startsWith('/api');

  if (accessKey) {
    const cookie = req.cookies.get(GATE_COOKIE)?.value;
    const header = req.headers.get('x-access-key');
    const expected = await deriveGateToken(accessKey);
    const authed =
      (cookie !== undefined && constantTimeEqual(cookie, expected)) ||
      (header !== null && constantTimeEqual(header, accessKey));
    if (authed) return NextResponse.next();
  }

  if (isApi) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = '/gate';
  url.search = `?from=${encodeURIComponent(req.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|gate|api/gate|api/cron|api/health).*)'],
};
