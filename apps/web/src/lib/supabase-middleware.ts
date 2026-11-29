import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/** Refresh Auth cookies before server components, where cookie writes are unavailable. */
export async function refreshSupabaseSession(request: NextRequest): Promise<{ response: NextResponse; authenticated: boolean }> {
  let response = NextResponse.next({ request });
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL']?.trim();
  const key = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY']?.trim();
  if (!url || !key) return { response, authenticated: false };

  const supabase = createServerClient(url, key, {
    cookieOptions: { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values) {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values) response.cookies.set(name, value, options);
      },
    },
  });
  // The application still validates identity and membership at each data entry point.
  const { data, error } = await supabase.auth.getUser();
  return { response, authenticated: !error && data.user !== null };
}
