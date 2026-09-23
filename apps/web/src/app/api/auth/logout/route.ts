import { NextResponse } from 'next/server';
import { isSameOriginMutation } from '@/lib/request-origin';
import { cookies } from 'next/headers';
import { ACCESS_COOKIE, REFRESH_COOKIE, signOutAuth } from '@/lib/auth-api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const store = await cookies();
  const access = store.get(ACCESS_COOKIE)?.value;
  if (access) {
    try {
      await signOutAuth(access);
    } catch {
      // Local session removal is authoritative for this application even if remote revoke failed.
    }
  }

  const response = NextResponse.redirect(new URL('/login', req.url), { status: 303 });
  response.cookies.delete(ACCESS_COOKIE);
  response.cookies.delete(REFRESH_COOKIE);
  return response;
}
