/**
 * Drizzle >=0.45 throws `DrizzleQueryError`, whose message carries the SQL text and its bound
 * parameters. Such a message must never reach a client or be persisted. Matching the message
 * also covers errors that wrap it (TRPCError, `new Error(\`…: ${err.message}\`)`).
 */
export function containsQueryText(message: string): boolean {
  return message.includes('Failed query:');
}

/** The reason that may be persisted for a failure: its message, unless it carries a query. */
export function storableErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || containsQueryText(err.message)) return fallback;
  return err.message;
}
