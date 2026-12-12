import type { NextRequest } from 'next/server';
import { handlers } from '@/lib/auth-handlers';
import { parseAuthMode } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

// The login surface exists only with AUTH_MODE=entra; in demo mode it is a plain 404 (OQ-019).
const enabled = (): boolean => parseAuthMode(process.env['AUTH_MODE']) === 'entra';
const notFound = (): Response => new Response('Not Found', { status: 404 });

export function GET(req: NextRequest): Promise<Response> | Response {
  return enabled() ? handlers.GET(req) : notFound();
}

export function POST(req: NextRequest): Promise<Response> | Response {
  return enabled() ? handlers.POST(req) : notFound();
}
