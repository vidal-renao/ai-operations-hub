/**
 * Structured one-line JSON logging (FR-HARD-04).
 *
 * One canonical shape across the web app, grep-able in Vercel logs:
 *   {"ts":"…","level":"error","src":"web","msg":"…","traceId":"…","tenantId":"…","err":{…}}
 *
 * Mirrors the workflow runner's format (`apps/web/src/lib/workflow/log.ts`, which predates this and
 * stays domain-specific with `src:"workflow-runner"`). Never log PII or record content — ids,
 * statuses, durations, and error metadata only.
 */

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogFields {
  traceId?: string | undefined;
  tenantId?: string | undefined;
  err?: unknown;
  [key: string]: unknown;
}

/** A short, URL-safe correlation id shown to the user and written to the logs for the same event. */
export function newTraceId(): string {
  // crypto.randomUUID is available in Node 22 and the edge runtime.
  return globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 14);
}

/** Serializes an unknown error to a bounded, log-safe object (message + stack, no PII). */
function serializeErr(err: unknown): Record<string, unknown> | undefined {
  if (err === undefined || err === null) return undefined;
  if (err instanceof Error) {
    return { name: err.name, message: err.message, stack: err.stack };
  }
  return { message: String(err) };
}

export function log(level: LogLevel, msg: string, fields: LogFields = {}): void {
  const { err, ...rest } = fields;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    src: 'web',
    msg,
    ...rest,
    ...(err !== undefined ? { err: serializeErr(err) } : {}),
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logInfo = (msg: string, fields?: LogFields): void => log('info', msg, fields);
export const logWarn = (msg: string, fields?: LogFields): void => log('warn', msg, fields);
export const logError = (msg: string, fields?: LogFields): void => log('error', msg, fields);
