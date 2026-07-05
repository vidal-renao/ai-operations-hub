'use client';

import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { getQueryClient } from '../query-client';
import type { AppRouter } from '@/server/routers/_app';

export const trpcHttpClient = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: '/api/trpc' })],
});

/** tRPC options proxy — use with useQuery / useMutation from @tanstack/react-query. */
export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: trpcHttpClient,
  queryClient: getQueryClient,
});
