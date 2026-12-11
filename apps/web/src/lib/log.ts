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

const ERROR_NAMES = new Set([
  'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError',
  'EvalError', 'AggregateError', 'AbortError', 'TimeoutError', 'TRPCError',
  'PostgresError', 'ZodError', 'StorageConfigError', 'StorageHttpError',
  'EmbedTimeoutError', 'EmbedHttpError', 'LlmTimeoutError', 'LlmCircuitOpenError',
]);

const ERROR_CODES = new Set([
  'PARSE_ERROR', 'BAD_REQUEST', 'INTERNAL_SERVER_ERROR', 'NOT_IMPLEMENTED',
  'BAD_GATEWAY', 'SERVICE_UNAVAILABLE', 'GATEWAY_TIMEOUT', 'UNAUTHORIZED',
  'FORBIDDEN', 'NOT_FOUND', 'METHOD_NOT_SUPPORTED', 'TIMEOUT', 'CONFLICT',
  'PRECONDITION_FAILED', 'PAYLOAD_TOO_LARGE', 'UNPROCESSABLE_CONTENT',
  'TOO_MANY_REQUESTS', 'CLIENT_CLOSED_REQUEST',
  'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'EPIPE',
]);

/** Keep bounded diagnostic categories. Provider messages, SQL and stacks may contain secrets. */
export function serializeErrorMetadata(err: unknown): Record<string, unknown> | undefined {
  if (err === undefined || err === null) return undefined;
  try {
    if (!(err instanceof Error)) return { name: 'NonError', type: typeof err };
    const name = err.name;
    const metadata: Record<string, unknown> = { name: ERROR_NAMES.has(name) ? name : 'Error' };
    const diagnostic = err as Error & { code?: unknown; status?: unknown };
    // drizzle >=0.45 wraps the driver failure; its SQLSTATE is on `cause`.
    const code = diagnostic.code ?? (err.cause as { code?: unknown } | null | undefined)?.code;
    // SQLSTATE is a five-character diagnostic code, beginning with a numeric class.
    if (typeof code === 'string' && (ERROR_CODES.has(code) || /^[0-9]{2}[0-9A-Z]{3}$/.test(code))) {
      metadata['code'] = code;
    }
    const status = diagnostic.status;
    if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599) {
      metadata['status'] = status;
    }
    return metadata;
  } catch {
    // Logging must still work for thrown objects with unreadable diagnostic properties.
    return { name: 'UnknownError' };
  }
}

export function log(level: LogLevel, msg: string, fields: LogFields = {}): void {
  const { err, ...rest } = fields;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    src: 'web',
    msg,
    ...rest,
    ...(err !== undefined ? { err: serializeErrorMetadata(err) } : {}),
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logInfo = (msg: string, fields?: LogFields): void => log('info', msg, fields);
export const logWarn = (msg: string, fields?: LogFields): void => log('warn', msg, fields);
export const logError = (msg: string, fields?: LogFields): void => log('error', msg, fields);
