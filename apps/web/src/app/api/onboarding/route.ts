import { NextResponse } from 'next/server';
import { isSameOriginMutation } from '@/lib/request-origin';
import { hubConfig } from '@hub/core';
import { createOrganizationForUser } from '@hub/db';
import { getSession } from '@/lib/auth';
import { LOCALE_COOKIE, localeCookieOptions } from '@/lib/locale';

export const dynamic = 'force-dynamic';

const LOCALES = new Set(['en', 'es', 'de']);

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (session.memberships.length > 0) {
    return NextResponse.json({ error: 'User already belongs to an organization' }, { status: 409 });
  }

  const form = await req.formData();
  const name = String(form.get('name') ?? '').trim();
  const industry = String(form.get('industry') ?? '');
  const localeRaw = String(form.get('locale') ?? 'en');
  const locale = LOCALES.has(localeRaw) ? (localeRaw as 'en' | 'es' | 'de') : 'en';
  const template = hubConfig.industryTemplates.templates.find((item) => item.id === industry);
  const slug = slugify(name);

  if (name.length < 2 || name.length > 120 || !slug || !template) {
    return NextResponse.json({ error: 'Invalid organization details' }, { status: 400 });
  }

  try {
    const result = await createOrganizationForUser({
      userId: session.actorId,
      name,
      slug,
      industry: template.id,
      activeModules: template.defaultModules,
      locale,
    });
    const response = NextResponse.json(result, { status: 201 });
    response.cookies.set(LOCALE_COOKIE, locale, localeCookieOptions());
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'user_already_has_organization') {
      return NextResponse.json({ error: 'User already belongs to an organization' }, { status: 409 });
    }
    if (/unique|duplicate/i.test(message)) {
      return NextResponse.json({ error: 'That organization name is already in use.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Could not create the organization' }, { status: 500 });
  }
}
