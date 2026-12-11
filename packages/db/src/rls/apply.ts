/** RLS changes belong to reviewed, versioned migrations for the shared hub schema. */
console.error('[rls:apply] RLS installation requires reviewed versioned SQL and the recovered hub baseline. Follow docs/plan/database-baseline.md, then verify with pnpm rls-check.');
process.exitCode = 1;

export {};
