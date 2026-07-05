import { Queue } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import { WORKFLOW_QUEUE, WorkflowJobSchema } from './jobs.js';
import type { WorkflowJob } from './jobs.js';

let _queue: Queue | null = null;

/**
 * Redis connection options parsed from REDIS_URL (Upstash: rediss:// — TLS).
 * We hand bullmq plain options (not an ioredis instance) so there is exactly
 * one ioredis version in play — bullmq's own.
 * maxRetriesPerRequest: null is required by BullMQ workers.
 * NOTE: Upstash free tier (10k commands/day) is dev/staging only — production
 * needs a paid plan (BullMQ polls, commands add up fast).
 */
export function getRedisOptions(): ConnectionOptions {
  const raw = process.env['REDIS_URL'];
  if (!raw) {
    throw new Error('REDIS_URL is required for workflow queue (Upstash rediss:// URL).');
  }
  const url = new URL(raw);
  const opts: Record<string, unknown> = {
    host: url.hostname,
    port: Number(url.port || 6379),
    maxRetriesPerRequest: null,
  };
  if (url.username) opts['username'] = decodeURIComponent(url.username);
  if (url.password) opts['password'] = decodeURIComponent(url.password);
  if (url.protocol === 'rediss:') opts['tls'] = {};
  return opts as ConnectionOptions;
}

/** Enqueue-side queue handle (used from Vercel tRPC procedures). */
export function getWorkflowQueue(): Queue {
  if (!_queue) {
    _queue = new Queue(WORKFLOW_QUEUE, { connection: getRedisOptions() });
  }
  return _queue;
}

/** Validated enqueue — the only way jobs enter the workflow queue. */
export async function enqueueWorkflowRun(job: WorkflowJob): Promise<string> {
  const data = WorkflowJobSchema.parse(job);
  const added = await getWorkflowQueue().add(data.workflowId, data, {
    removeOnComplete: 100,
    removeOnFail: 500,
    attempts: 1, // workflow steps are not idempotent yet — no blind retries
  });
  return added.id ?? data.runId;
}

/** Graceful shutdown (worker + scripts). */
export async function closeQueue(): Promise<void> {
  if (_queue) await _queue.close();
  _queue = null;
}
