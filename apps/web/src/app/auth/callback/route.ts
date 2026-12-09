import { NextResponse } from 'next/server';
import { createSupabaseServerClient, isSupabaseConfigured } from '@/lib/supabase-server';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const appUrl = process.env['APP_URL']?.trim();
  const configured = appUrl && URL.canParse(appUrl) ? new URL(appUrl) : null;
  // Keep the browser on the origin that served signup and holds the auth cookies.
  const origin = configured?.protocol === 'https:' || configured?.protocol === 'http:' ? configured.origin : url.origin;
  const code = url.searchParams.get('code');
  if (code && isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL('/', origin));
  }
  return NextResponse.redirect(new URL('/login?error=callback', origin));
}
