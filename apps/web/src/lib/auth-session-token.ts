import { createHash } from 'node:crypto';

/**
 * SHA-256 of a session token, hex-encoded (T-1053 decision 6, risk R7).
 *
 * `hub.session.session_token` stores this digest, never the cookie value, so a database read
 * cannot be replayed as a login. Session tokens are 256-bit random values (Auth.js), so an
 * unsalted fast hash is sufficient: there is nothing to brute-force.
 */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
