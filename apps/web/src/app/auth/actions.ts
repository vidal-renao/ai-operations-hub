'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { hubConfig } from '@hub/core';
import { provisionOrganizationForUser } from '@hub/db';
import { createSupabaseServerClient, isSupabaseConfigured } from '@/lib/supabase-server';
import { logError, newTraceId } from '@/lib/log';

const Credentials = z.object({ email: z.string().trim().email(), password: z.string().min(1) });
const CompanyInput = z.object({ name: z.string().trim().min(1).max(255), industry: z.enum(['hotel', 'real_estate', 'it_msp']) });

export async function signInAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) redirect('/login?error=configuration');
  const parsed = Credentials.safeParse({ email: form.get('email'), password: form.get('password') });
  if (!parsed.success) redirect('/login?error=credentials');

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) redirect('/login?error=credentials');
  redirect('/');
}

export async function signUpAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) redirect('/register?error=configuration');
  const parsed = Credentials.safeParse({ email: form.get('email'), password: form.get('password') });
  if (!parsed.success) redirect('/register?error=invalid');
  const appUrl = process.env['APP_URL']?.trim();
  const origin = z.string().url().safeParse(appUrl);
  if (!origin.success) redirect('/register?error=configuration');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: new URL('/auth/callback', origin.data).href },
  });
  if (error) redirect('/register?error=invalid');
  if (data.session) redirect('/setup');
  redirect('/login?notice=verify');
}

export async function setupCompanyAction(form: FormData): Promise<void> {
  const parsed = CompanyInput.safeParse({ name: form.get('name'), industry: form.get('industry') });
  if (!parsed.success) redirect('/setup?error=invalid');
  if (!isSupabaseConfigured()) redirect('/login?error=configuration');

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email) redirect('/login');
  const template = hubConfig.industryTemplates.templates.find((item) => item.id === parsed.data.industry);
  if (!template) redirect('/setup?error=invalid');

  let tenantSlug: string;
  try {
    const company = await provisionOrganizationForUser({
      authUserId: data.user.id, email: data.user.email,
      name: parsed.data.name, industry: parsed.data.industry, activeModules: template.defaultModules,
    });
    tenantSlug = company.tenantSlug;
  } catch {
    logError('Company registration failed', { traceId: newTraceId() });
    redirect('/setup?error=provision');
  }
  redirect(`/app/${tenantSlug}/dashboard`);
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) redirect('/login?error=signout');
  }
  redirect('/login');
}
