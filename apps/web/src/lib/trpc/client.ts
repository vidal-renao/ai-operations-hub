'use client';

import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { getQueryClient } from '../query-client';
import type { AppRouter } from '@/server/routers/_app';

function currentTenantHeader(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const match = window.location.pathname.match(/^\/app\/([^/]+)/);
  if (!match?.[1]) return {};
  return { 'x-tenant-slug': decodeURIComponent(match[1]) };
}

export const trpcHttpClient = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: '/api/trpc',
      headers: currentTenantHeader,
    }),
  ],
});

/** tRPC options proxy — use with useQuery / useMutation from @tanstack/react-query. */
export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: trpcHttpClient,
  queryClient: getQueryClient,
});
