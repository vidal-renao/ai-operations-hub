import { NextResponse } from 'next/server';
import { isSameOriginMutation } from '@/lib/request-origin';
import { requestPasswordRecovery } from '@/lib/auth-api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const form = await req.formData();
  const email = String(form.get('email') ?? '').trim().toLowerCase();

  // Anti-enumeration: the UI receives the same response regardless of account existence.
  if (email) {
    try {
      const origin = new URL(req.url).origin;
      await requestPasswordRecovery(email, `${origin}/reset-password`);
    } catch {
      // Intentionally indistinguishable.
    }
  }

  return NextResponse.redirect(new URL('/forgot-password?sent=1', req.url), { status: 303 });
}
