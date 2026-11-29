/** Automatic migration execution requires the historical hub baseline first. */
console.error('[db:migrate] The historical hub baseline is incomplete in this checkout. Recover and review it before applying the numbered delta SQL. Follow docs/plan/database-baseline.md.');
process.exitCode = 1;

export {};
