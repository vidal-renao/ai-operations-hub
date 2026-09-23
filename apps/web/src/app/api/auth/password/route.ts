import { NextResponse } from 'next/server';
import { isSameOriginMutation } from '@/lib/request-origin';
import { cookies } from 'next/headers';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  signOutAuth,
  updateAuthPassword,
} from '@/lib/auth-api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const form = await req.formData();
  const password = String(form.get('password') ?? '');
  const confirm = String(form.get('confirm') ?? '');

  if (password.length < 12 || password.length > 128 || password !== confirm) {
    return NextResponse.redirect(new URL('/reset-password?error=invalid', req.url), { status: 303 });
  }

  const store = await cookies();
  const access = store.get(ACCESS_COOKIE)?.value;
  if (!access) {
    return NextResponse.redirect(new URL('/reset-password?error=session', req.url), { status: 303 });
  }

  try {
    await updateAuthPassword(access, password);
    try {
      await signOutAuth(access);
    } catch {
      // Password update succeeded; local cookie clearing still prevents accidental reuse.
    }
    const response = NextResponse.redirect(new URL('/login?password_reset=1', req.url), { status: 303 });
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
    return response;
  } catch {
    return NextResponse.redirect(new URL('/reset-password?error=update', req.url), { status: 303 });
  }
}
