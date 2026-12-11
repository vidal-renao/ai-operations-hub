import { describe, expect, it } from 'vitest';
import { TRPCError } from '@trpc/server';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { permissionProcedure, router } from './trpc';
import type { TrpcContext } from './context';

const SQL = 'select "id" from "hub"."crm_contact" where "email" = $1';
const PARAM = 'confidential@example.invalid';

/** Same shape and message format as drizzle-orm >=0.45 (pinned by packages/db). */
class QueryError extends Error {
  constructor(readonly query = SQL, readonly params = [PARAM]) {
    super(`Failed query: ${query}\nparams: ${params}`, { cause: Object.assign(new Error('duplicate key'), { code: '23505' }) });
  }
}

const procedure = permissionProcedure('docs.view');
const testRouter = router({
  unexpected: procedure.query(() => { throw new QueryError(); }),
  mappedWithoutMessage: procedure.query(() => { throw new TRPCError({ code: 'CONFLICT', cause: new QueryError() }); }),
  wrapped: procedure.query(() => { throw new Error(`save failed: ${new QueryError().message}`); }),
  deliberate: procedure.query(() => { throw new TRPCError({ code: 'CONFLICT', message: 'Hotel record already exists', cause: new QueryError() }); }),
});

const context: TrpcContext = { actorId: 'user-a', tenantSlug: 'tenant-a', userPermissions: ['docs.view'] };

async function call(path: string): Promise<{ status: number; body: string }> {
  const response = await fetchRequestHandler({
    endpoint: '/api/trpc',
    req: new Request(`http://localhost/api/trpc/${path}`),
    router: testRouter,
    createContext: () => context,
  });
  return { status: response.status, body: await response.text() };
}

describe('tRPC responses never carry database queries', () => {
  it.each([
    ['unexpected', 500, 'Internal server error'],
    ['mappedWithoutMessage', 409, 'Internal server error'],
    ['wrapped', 500, 'Internal server error'],
    ['deliberate', 409, 'Hotel record already exists'],
  ])('%s', async (path, status, message) => {
    const response = await call(path);
    expect(response.status).toBe(status);
    expect(JSON.parse(response.body)).toMatchObject({ error: { message } });
    for (const secret of ['Failed query', 'crm_contact', PARAM, 'stack']) {
      expect(response.body).not.toContain(secret);
    }
  });
});
