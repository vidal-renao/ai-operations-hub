import { getServiceDb, getCronHealthSnapshot } from '@hub/db';

export const dynamic = 'force-dynamic';

const DEGRADED_AFTER_SECONDS = 120;
const DOWN_AFTER_SECONDS = 300;

/**
 * Unauthenticated cron health probe. Exposes only operational counters —
 * no tenant data, no ids, no secrets.
 * down: no successful tick in >5 min (pg_cron dead, deploy broken, or secret mismatch).
 */
export async function GET(): Promise<Response> {
  const snapshot = await getCronHealthSnapshot(getServiceDb());

  const lastTickMs = snapshot.lastTickAt ? new Date(snapshot.lastTickAt).getTime() : null;
  const tickAgeSeconds = lastTickMs === null ? null : Math.floor((Date.now() - lastTickMs) / 1000);

  let status: 'ok' | 'degraded' | 'down';
  if (tickAgeSeconds === null || tickAgeSeconds > DOWN_AFTER_SECONDS) status = 'down';
  else if (tickAgeSeconds > DEGRADED_AFTER_SECONDS) status = 'degraded';
  else status = 'ok';

  return Response.json({
    status,
    lastSuccessfulTick: snapshot.lastTickAt,
    tickAgeSeconds,
    queuedRuns: snapshot.queuedRuns,
    oldestQueuedAgeSeconds: snapshot.oldestQueuedAgeSeconds,
  });
}
