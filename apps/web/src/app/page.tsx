import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { createSupabaseServerClient, isSupabaseConfigured } from '@/lib/supabase-server';
import { getSessionStartPath } from '@/lib/session-start-path';

// The redirect depends on the current authentication configuration and session.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  if (!isSupabaseConfigured()) redirect('/login?error=configuration');
  const session = await getSession();
  if (session) {
    const startPath = await getSessionStartPath(session);
    redirect(startPath ?? '/login?error=permissions');
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect('/login');
  redirect('/setup');
}
