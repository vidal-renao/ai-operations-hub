import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { appRouter } from '@/server/routers/_app';
import { createContext } from '@/server/context';
import { logError } from '@/lib/log';
import { isSameOriginMutation } from '@/lib/request-origin';

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: '/api/trpc',
    req,
    router: appRouter,
    createContext: () => createContext(req),
    // Server-side errors get a structured log line (FR-HARD-04). INPUT/UNAUTHORIZED etc. are
    // client faults and stay quiet; only unexpected server failures (5xx-class) are logged.
    onError: ({ error, path, type }) => {
      if (error.code === 'INTERNAL_SERVER_ERROR') {
        logError('trpc handler error', {
          err: error,
          tenantId: req.headers.get('x-tenant-slug') ?? undefined,
          path: path ?? '<none>',
          type,
        });
      }
    },
  });

export { handler as GET };

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) {
    return Response.json({ error: 'invalid_origin' }, { status: 403 });
  }
  return handler(req);
}
