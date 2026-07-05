'use client';

import { QueryClient } from '@tanstack/react-query';

let browserQueryClient: QueryClient | undefined;

/** Returns the browser-singleton QueryClient (or a fresh one on the server). */
export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return new QueryClient();
  if (!browserQueryClient) browserQueryClient = new QueryClient();
  return browserQueryClient;
}
