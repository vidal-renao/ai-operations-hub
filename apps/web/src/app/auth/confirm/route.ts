import { NextResponse } from 'next/server';
import {
  ACCESS_COOKIE, REFRESH_COOKIE, authCookieOptions, verifyOtp,
} from '@/lib/auth-api';
import { LOCALE_COOKIE, localeCookieOptions } from '@/lib/locale';

export const dynamic = 'force-dynamic';

const ALLOWED_TYPES = new Set(['email', 'signup', 'invite', 'magiclink']);

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const tokenHash = url.searchParams.get('token_hash')?.trim() ?? '';
  const type = url.searchParams.get('type')?.trim() ?? '';
  const requestedNext = url.searchParams.get('next') ?? '/';
  const next = requestedNext.startsWith('/') && !requestedNext.startsWith('//') ? requestedNext : '/';

  if (!tokenHash || !ALLOWED_TYPES.has(type)) {
    return NextResponse.redirect(new URL('/login?error=confirmation', req.url), { status: 303 });
  }

  try {
    const session = await verifyOtp(tokenHash, type);
    const response = NextResponse.redirect(new URL(next, req.url), { status: 303 });
    response.cookies.set(ACCESS_COOKIE, session.access_token, authCookieOptions(session.expires_in));
    response.cookies.set(REFRESH_COOKIE, session.refresh_token, authCookieOptions(60 * 60 * 24 * 30));

    const locale = session.user.user_metadata?.['locale'];
    if (locale === 'en' || locale === 'es' || locale === 'de') {
      response.cookies.set(LOCALE_COOKIE, locale, localeCookieOptions());
    }
    return response;
  } catch {
    return NextResponse.redirect(new URL('/login?error=confirmation', req.url), { status: 303 });
  }
}
