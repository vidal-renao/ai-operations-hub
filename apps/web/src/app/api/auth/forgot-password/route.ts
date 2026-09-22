import { NextResponse } from 'next/server';
import { requestPasswordRecovery } from '@/lib/auth-api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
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
