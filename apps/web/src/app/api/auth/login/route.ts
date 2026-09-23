import { NextResponse } from 'next/server';
import { isSameOriginMutation } from '@/lib/request-origin';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  authCookieOptions,
  signInWithPassword,
} from '@/lib/auth-api';

export const dynamic = 'force-dynamic';

function safeNext(value: FormDataEntryValue | null): string {
  const path = typeof value === 'string' ? value : '/';
  return path.startsWith('/') && !path.startsWith('//') ? path : '/';
}

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const form = await req.formData();
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const next = safeNext(form.get('next'));

  if (!email || !password) {
    const url = new URL('/login', req.url);
    url.searchParams.set('error', 'missing');
    url.searchParams.set('next', next);
    return NextResponse.redirect(url, { status: 303 });
  }

  try {
    const session = await signInWithPassword(email, password);
    const response = NextResponse.redirect(new URL(next, req.url), { status: 303 });
    response.cookies.set(ACCESS_COOKIE, session.access_token, authCookieOptions(session.expires_in));
    response.cookies.set(
      REFRESH_COOKIE,
      session.refresh_token,
      authCookieOptions(60 * 60 * 24 * 30),
    );
    return response;
  } catch {
    const url = new URL('/login', req.url);
    url.searchParams.set('error', 'invalid');
    url.searchParams.set('next', next);
    return NextResponse.redirect(url, { status: 303 });
  }
}
