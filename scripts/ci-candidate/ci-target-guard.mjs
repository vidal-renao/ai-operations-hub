import { pathToFileURL } from 'node:url';

// Candidate for disposable CI only. No network or database operations.
export function assertCiTarget(env) {
  if (env.CI !== 'true' || env.HUB_CI_DISPOSABLE !== '1') throw new Error('CI_TARGET_DENIED');
  const expected = {
    DATABASE_URL: 'hub_ci_runtime',
    DATABASE_SERVICE_URL: 'hub_ci_service',
  };
  for (const [key, role] of Object.entries(expected)) {
    const raw = env[key];
    if (typeof raw !== 'string' || !raw.startsWith('postgresql://')) throw new Error('CI_TARGET_DENIED');
    let url;
    try { url = new URL(raw); } catch { throw new Error('CI_TARGET_DENIED'); }
    if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' || url.port !== '5432' ||
        url.pathname !== '/hub_ci' || url.username !== role || !url.password || url.search || url.hash ||
        raw !== url.href) throw new Error('CI_TARGET_DENIED');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { assertCiTarget(process.env); console.log('CI_TARGET_SYNTAX_OK'); }
  catch { console.error('CI_TARGET_DENIED'); process.exitCode = 1; }
}
