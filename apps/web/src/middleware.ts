import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  authCookieOptions,
  refreshAuthSession,
} from '@/lib/auth-api';
import { resolveTraceContext } from '@/lib/trace-context';

const PUBLIC_PATHS = new Set([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/auth/callback',
  '/auth/confirm',
]);

function isPublic(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith('/api/auth/')) return true;
  if (pathname.startsWith('/api/cron/')) return true;
  if (pathname.startsWith('/api/health/')) return true;
  return false;
}

function unauthorized(req: NextRequest, traceId?: string, traceparent?: string): NextResponse {
  if (req.nextUrl.pathname.startsWith('/api/')) {
    const response = NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    if (traceId) response.headers.set('x-trace-id', traceId);
    if (traceparent) response.headers.set('traceparent', traceparent);
    return response;
  }
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = new URLSearchParams({ next: req.nextUrl.pathname }).toString();
  const response = NextResponse.redirect(url);
  if (traceId) response.headers.set('x-trace-id', traceId);
  if (traceparent) response.headers.set('traceparent', traceparent);
  return response;
}

/**
 * Session-presence gate + refresh rotation.
 * Identity and tenant membership are verified again server-side by getSession()/tRPC context.
 */
export async function middleware(req: NextRequest): Promise<NextResponse> {
  const trace = resolveTraceContext(req.headers.get('traceparent'));
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('traceparent', trace.traceparent);
  requestHeaders.set('x-trace-id', trace.traceId);

  const next = () => {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set('x-trace-id', trace.traceId);
    response.headers.set('traceparent', trace.traceparent);
    return response;
  };

  if (isPublic(req.nextUrl.pathname)) return next();

  const accessToken = req.cookies.get(ACCESS_COOKIE)?.value;
  if (accessToken) return next();

  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return unauthorized(req, trace.traceId, trace.traceparent);

  try {
    const session = await refreshAuthSession(refreshToken);
    const response = next();
    response.cookies.set(ACCESS_COOKIE, session.access_token, authCookieOptions(session.expires_in));
    response.cookies.set(
      REFRESH_COOKIE,
      session.refresh_token,
      authCookieOptions(60 * 60 * 24 * 30),
    );
    return response;
  } catch {
    const response = unauthorized(req, trace.traceId, trace.traceparent);
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
    return response;
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
