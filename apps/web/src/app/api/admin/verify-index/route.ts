/**
 * ⚠️ TEMPORARY verification endpoint — Voyage mission D.3 only. REMOVE after the run.
 *
 * Executes the CTO-approved demo-ticket indexer (src/lib/verify/index-demo-tickets.ts)
 * inside production, where VOYAGE_API_KEY / DATABASE_URL live as sensitive env vars that
 * cannot be pulled to a local clone. Same hard demo-tenant allowlist, same idempotent
 * upserts, same cost + audit trail as the manual script.
 *
 * Auth: sits BEHIND the ACCESS_KEY middleware gate (like every /api route except
 * cron/health), plus requires an explicit `x-confirm: index-demo` header so a stray
 * authenticated POST cannot trigger it by accident.
 */
import { NextResponse } from 'next/server';
import { indexDemoTickets } from '@/lib/verify/index-demo-tickets';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request): Promise<NextResponse> {
  if (req.headers.get('x-confirm') !== 'index-demo') {
    return NextResponse.json({ error: 'missing x-confirm: index-demo' }, { status: 400 });
  }
  try {
    const result = await indexDemoTickets();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'indexing failed' },
      { status: 500 },
    );
  }
}
