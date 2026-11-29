import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env['NEXT_PUBLIC_SUPABASE_URL']?.trim() &&
    process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY']?.trim(),
  );
}

/** Cookie-backed Auth client. Memberships and roles are resolved separately in hub. */
export async function createSupabaseServerClient() {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL']?.trim();
  const key = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY']?.trim();
  if (!url || !key) throw new Error('Supabase Auth configuration is required');
  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookieOptions: { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(values) {
        try {
          for (const { name, value, options } of values) cookieStore.set(name, value, options);
        } catch {
          // Server components cannot write cookies. Middleware persists refreshes.
        }
      },
    },
  });
}
