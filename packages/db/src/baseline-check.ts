import { getServiceSql } from './client.js';
import { inspectDatabaseBaseline } from './baseline.js';

async function main(): Promise<void> {
  const sql = getServiceSql();
  try {
    const report = await inspectDatabaseBaseline();
    if (report.issues.length > 0) {
      for (const issue of report.issues) console.error(`[baseline] ${issue}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[baseline] Structural inventory matches ${report.expectedTables} declared hub tables.`);
    console.log('[baseline] Review recovered SQL, indexes, constraints, triggers and grants before migration. Run rls-check with both configured roles.');
  } finally {
    await sql.end();
  }
}

main().catch((error: Error) => {
  console.error('[baseline] Inspection failed:', error.message);
  process.exitCode = 1;
});
