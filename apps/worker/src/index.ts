import { Worker } from 'bullmq';
import { z } from 'zod';
import { WORKFLOW_QUEUE, getRedisOptions, closeQueue } from '@hub/queue';
import { processWorkflowJob } from './processor.js';

/**
 * ai-ops-hub-worker — standalone BullMQ consumer (Railway, EU).
 * DATABASE_URL here must be the DIRECT Supabase connection (not the pooled
 * Supavisor URL): this is an always-on process and transaction-mode pooling
 * breaks prepared statements. The pooled URL stays Vercel-only.
 */

const EnvSchema = z.object({
  REDIS_URL:         z.string().min(1, 'REDIS_URL (Upstash rediss://) is required'),
  DATABASE_URL:      z.string().min(1, 'DATABASE_URL (DIRECT Supabase connection) is required'),
  ANTHROPIC_API_KEY: z.string().min(1, 'ANTHROPIC_API_KEY is required for ai nodes'),
});

const env = EnvSchema.safeParse(process.env);
if (!env.success) {
  console.error('[worker] invalid environment:');
  for (const issue of env.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}
if (env.data.DATABASE_URL.includes('pooler.supabase.com')) {
  console.error('[worker] DATABASE_URL points at the Supavisor pooler — use the DIRECT connection for the worker.');
  process.exit(1);
}

const worker = new Worker(WORKFLOW_QUEUE, processWorkflowJob, {
  connection: getRedisOptions(),
  concurrency: 5,
});

worker.on('completed', (job) => {
  console.log(`[worker] job ${job.id} completed`);
});
worker.on('failed', (job, err) => {
  console.error(`[worker] job ${job?.id ?? '?'} failed: ${err.message}`);
});
worker.on('error', (err) => {
  console.error(`[worker] error: ${err.message}`);
});

console.log(`[worker] ai-ops-hub-worker listening on queue '${WORKFLOW_QUEUE}' (concurrency 5)`);

async function shutdown(signal: string): Promise<void> {
  console.log(`[worker] ${signal} received — draining…`);
  await worker.close();
  await closeQueue();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT',  () => void shutdown('SIGINT'));
