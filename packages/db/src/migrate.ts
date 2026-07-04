export {};

// T-0005 (M0 / Phase C): Run Drizzle migrations against Supabase.
// Requires DATABASE_URL to be configured (set up in Phase C).
const DATABASE_URL = process.env['DATABASE_URL'];

if (!DATABASE_URL) {
  console.warn('[db:migrate] DATABASE_URL is not set — configure Supabase first (Phase C).');
  process.exit(0);
}

console.log('[db:migrate] Running migrations… (implementation pending T-0005)');
