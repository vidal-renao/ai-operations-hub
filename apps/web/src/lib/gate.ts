/**
 * Access gate for the demo-mode deployment.
 *
 * Until real SSO lands (T-0105) the whole app is protected by a single shared
 * ACCESS_KEY. The middleware admits a request when either:
 *   - cookie `hub_access` equals the derived token HMAC(ACCESS_KEY, GATE_MESSAGE), or
 *   - header `x-access-key` equals ACCESS_KEY (for curl / automation / E2E).
 *
 * The raw key is never stored in the cookie — only its HMAC. Uses Web Crypto so
 * the same code runs in the Edge middleware and in Node route handlers.
 */

export const GATE_COOKIE = 'hub_access';
const GATE_MESSAGE = 'ai-ops-hub-gate-v1';
const encoder = new TextEncoder();

/** Derives the opaque cookie token from the access key. */
export async function deriveGateToken(accessKey: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(accessKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(GATE_MESSAGE));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Length-checked constant-time string comparison (no early return on content). */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
