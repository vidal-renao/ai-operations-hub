import { NextResponse } from 'next/server';
import {
import { isLocale, LOCALE_COOKIE, localeCookieOptions } from '@/lib/locale';
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  authCookieOptions,
  getAuthUser,
  refreshAuthSession,
} from '@/lib/auth-api';

export const dynamic = 'force-dynamic';

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(req.url).origin;
  } catch {
    return false;
  }
}

/**
 * Converts the one-time browser redirect session into HttpOnly application cookies.
 * Used after Supabase email-confirmation/recovery redirects. The refresh token is exchanged and
 * the returned access token is verified before any cookie is accepted.
 */
export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) {
    return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  }

  let body: { refreshToken?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }

  if (!body.refreshToken) {
    return NextResponse.json({ error: 'missing_refresh_token' }, { status: 400 });
  }

  try {
    const session = await refreshAuthSession(body.refreshToken);
    const user = await getAuthUser(session.access_token);

    const response = NextResponse.json({ ok: true });
    response.cookies.set(ACCESS_COOKIE, session.access_token, authCookieOptions(session.expires_in));
    response.cookies.set(
      REFRESH_COOKIE,
      session.refresh_token,
      authCookieOptions(60 * 60 * 24 * 30),
    );
    const preferred = user.user_metadata?.['locale'];
    if (isLocale(preferred)) response.cookies.set(LOCALE_COOKIE, preferred, localeCookieOptions());
    return response;
  } catch {
    return NextResponse.json({ error: 'invalid_session' }, { status: 401 });
  }
}
