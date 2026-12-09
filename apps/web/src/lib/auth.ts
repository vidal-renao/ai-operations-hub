import { getSupabaseMembership } from '@hub/db';
import { createSupabaseServerClient, isSupabaseConfigured } from './supabase-server';

export interface Session {
  /** Application identity used for audit entries, resolved from verified Supabase identity. */
  actorId: string;
  permissions: readonly string[];
  tenantId: string;
  tenantSlug: string;
}

export interface GetSessionOptions {
  tenantSlug?: string | undefined;
}

/** Resolve one verified identity and its single company. Unassigned users have no access. */
export async function getSession(opts: GetSessionOptions = {}): Promise<Session | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const membership = await getSupabaseMembership(data.user.id);
  if (!membership) return null;
  if (opts.tenantSlug !== undefined && opts.tenantSlug !== membership.tenantSlug) return null;
  return membership;
}
