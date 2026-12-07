/**
 * TLS option for postgres.js connections. Default is unchanged: TLS on, certificate not
 * verified (Supabase pooler uses a self-signed chain). The ONLY opt-out is an explicit
 * `sslmode=disable` in DATABASE_URL, used for the throwaway Postgres service container in CI.
 */
export function sslOptionFor(databaseUrl: string): false | { rejectUnauthorized: false } {
  try {
    if (new URL(databaseUrl).searchParams.get('sslmode') === 'disable') return false;
  } catch {
    // Unparseable URL: keep the secure default and let the driver report the real error.
  }
  return { rejectUnauthorized: false };
}
