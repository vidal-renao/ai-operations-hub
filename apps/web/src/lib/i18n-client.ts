/**
 * Pure client-safe message lookup — no next/headers import.
 * Pair with getMessages() (server) which passes the namespace object as a prop.
 */
export function msg(messages: Record<string, unknown>, key: string): string {
  let cur: unknown = messages;
  for (const part of key.split('.')) {
    if (typeof cur !== 'object' || cur === null) return '';
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string' ? cur : '';
}
