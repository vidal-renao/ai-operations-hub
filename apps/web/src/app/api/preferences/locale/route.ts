import { NextResponse } from 'next/server';
import { isSameOriginMutation } from '@/lib/request-origin';
import { setUserLocale } from '@hub/db';
import { getSession } from '@/lib/auth';
import { isLocale, LOCALE_COOKIE, localeCookieOptions } from '@/lib/locale';

export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: { locale?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }

  if (!isLocale(body.locale)) {
    return NextResponse.json({ error: 'unsupported_locale' }, { status: 400 });
  }

  await setUserLocale(session.actorId, body.locale);
  const response = NextResponse.json({ ok: true, locale: body.locale });
  response.cookies.set(LOCALE_COOKIE, body.locale, localeCookieOptions());
  return response;
}
