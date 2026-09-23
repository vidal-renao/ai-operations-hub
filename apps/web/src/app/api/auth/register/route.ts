import { NextResponse } from 'next/server';
import { isSameOriginMutation } from '@/lib/request-origin';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  authCookieOptions,
  signUpWithPassword,
} from '@/lib/auth-api';
import { LOCALE_COOKIE, localeCookieOptions } from '@/lib/locale';

export const dynamic = 'force-dynamic';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOCALES = new Set(['en', 'es', 'de']);

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const form = await req.formData();
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  const name = String(form.get('name') ?? '').trim();
  const localeRaw = String(form.get('locale') ?? 'en');
  const locale = LOCALES.has(localeRaw) ? (localeRaw as 'en' | 'es' | 'de') : 'en';

  if (!EMAIL.test(email) || password.length < 12 || password.length > 128) {
    const url = new URL('/register', req.url);
    url.searchParams.set('error', 'invalid');
    return NextResponse.redirect(url, { status: 303 });
  }

  try {
    const origin = new URL(req.url).origin;
    const result = await signUpWithPassword({
      email,
      password,
      ...(name ? { name } : {}),
      locale,
      redirectTo: `${origin}/auth/callback`,
    });

    if (result.session) {
      const response = NextResponse.redirect(new URL('/onboarding', req.url), { status: 303 });
      response.cookies.set(
        ACCESS_COOKIE,
        result.session.access_token,
        authCookieOptions(result.session.expires_in),
      );
      response.cookies.set(
        REFRESH_COOKIE,
        result.session.refresh_token,
        authCookieOptions(60 * 60 * 24 * 30),
      );
      response.cookies.set(LOCALE_COOKIE, locale, localeCookieOptions());
      return response;
    }

    const response = NextResponse.redirect(new URL('/register?check_email=1', req.url), { status: 303 });
    response.cookies.set(LOCALE_COOKIE, locale, localeCookieOptions());
    return response;
  } catch {
    // Do not surface provider internals or account-existence details.
    return NextResponse.redirect(new URL('/register?error=signup', req.url), { status: 303 });
  }
}
