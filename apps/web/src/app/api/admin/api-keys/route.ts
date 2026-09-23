import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { hasPermission } from '@hub/core';
import { audit, insertApiKey, revokeApiKey, withTenant } from '@hub/db';
import { getSession } from '@/lib/auth';
import { API_SCOPES, hashApiKey } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(req.url).origin; } catch { return false; }
}

async function authorized(tenantSlug: string) {
  const session = await getSession({ tenantSlug });
  if (!session?.tenantAuthorized || !session.tenantId) return null;
  if (!hasPermission(session.permissions, 'platform.admin')) return null;
  return session;
}

export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  let body: { tenantSlug?: string; name?: string; scopes?: unknown; expiresAt?: string | null };
  try { body = await req.json() as typeof body; } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }

  const tenantSlug = body.tenantSlug?.trim() ?? '';
  const name = body.name?.trim() ?? '';
  const scopes = Array.isArray(body.scopes)
    ? body.scopes.map(String).filter((scope) => (API_SCOPES as readonly string[]).includes(scope))
    : [];
  const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;

  if (!tenantSlug || name.length < 2 || name.length > 100 || scopes.length === 0 || (expiresAt && Number.isNaN(expiresAt.getTime()))) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const session = await authorized(tenantSlug);
  if (!session?.tenantId) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const secret = `aoh_live_${randomBytes(32).toString('base64url')}`;
  const prefix = secret.slice(0, 18);
  const row = await withTenant(session.tenantId, async (db) => {
    const created = await insertApiKey(db, {
      tenantId: session.tenantId!, name, keyPrefix: prefix, keyHash: hashApiKey(secret),
      scopes: [...new Set(scopes)], expiresAt, createdBy: session.actorId,
    });
    await audit(db, {
      tenantId: session.tenantId!, actorId: session.actorId,
      action: 'api_key.create', entityType: 'api_key', entityId: created.id,
      payload: { name, scopes: created.scopes, keyPrefix: prefix, expiresAt: expiresAt?.toISOString() ?? null },
    });
    return created;
  });

  return NextResponse.json({ id: row.id, secret, prefix, scopes: row.scopes }, { status: 201 });
}

export async function DELETE(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  let body: { tenantSlug?: string; id?: string };
  try { body = await req.json() as typeof body; } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const tenantSlug = body.tenantSlug?.trim() ?? '';
  const id = body.id?.trim() ?? '';
  const session = await authorized(tenantSlug);
  if (!session?.tenantId || !id) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  try {
    await withTenant(session.tenantId, async (db) => {
      const revoked = await revokeApiKey(db, session.tenantId!, id);
      await audit(db, {
        tenantId: session.tenantId!, actorId: session.actorId,
        action: 'api_key.revoke', entityType: 'api_key', entityId: revoked.id,
        payload: { name: revoked.name, keyPrefix: revoked.keyPrefix },
      });
    });
  } catch {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
