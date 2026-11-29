import { NextResponse } from 'next/server';
import { GATE_COOKIE, deriveGateToken, constantTimeEqual } from '@/lib/gate';

export const dynamic = 'force-dynamic';

/** Verifies the submitted access key and, on success, sets the gate cookie. */
export async function POST(req: Request): Promise<Response> {
  const accessKey = process.env['ACCESS_KEY']?.trim();
  if (!accessKey) {
    return NextResponse.json({ error: 'gate not configured' }, { status: 503 });
  }

  const form = await req.formData();
  const provided = String(form.get('key') ?? '').trim();
  const fromRaw = String(form.get('from') ?? '/');
  // Check the parsed origin too: URL parsing normalizes backslashes and controls.
  let from = '/';
  try {
    const target = new URL(fromRaw, req.url);
    if (fromRaw.startsWith('/') && target.origin === new URL(req.url).origin) {
      from = target.pathname + target.search + target.hash;
    }
  } catch {
    // Malformed destinations return to the application's home page.
  }

  if (!constantTimeEqual(provided, accessKey)) {
    const back = new URL('/gate', req.url);
    back.searchParams.set('from', from);
    back.searchParams.set('error', '1');
    return NextResponse.redirect(back, { status: 303 });
  }

  const res = NextResponse.redirect(new URL(from, req.url), { status: 303 });
  res.cookies.set(GATE_COOKIE, await deriveGateToken(accessKey), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
