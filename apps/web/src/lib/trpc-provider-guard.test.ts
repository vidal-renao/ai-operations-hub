import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Spec 0014 (FR-DOCFIX-04): a page that renders a client component using tRPC hooks must wrap it in
 * `TrpcProvider`, or React Query throws "No QueryClient set" and the route answers 500.
 * Heuristic: it follows direct `@/components/...` imports of each page only (not nested component chains).
 */
const SRC = join(__dirname, '..');

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (p.endsWith('.tsx')) yield p;
  }
}

const all = [...walk(SRC)];
const usesTrpc = new Set(all.filter((p) => readFileSync(p, 'utf8').includes("@/lib/trpc/client")));
const pages = all.filter((p) => p.endsWith('page.tsx'));

function importedComponents(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/from\s+'@\/(components\/[^']+)'/g)) {
    const base = join(SRC, m[1] as string);
    for (const cand of [`${base}.tsx`, join(base, 'index.tsx')]) if (existsSync(cand)) out.push(cand);
  }
  return out;
}

describe('TrpcProvider guard', () => {
  it('finds client components that use tRPC and pages that render them', () => {
    expect(usesTrpc.size).toBeGreaterThan(10);
    expect(pages.length).toBeGreaterThan(20);
  });

  it('every page rendering a tRPC client component contains TrpcProvider', () => {
    const offenders = pages
      .filter((p) => {
        const text = readFileSync(p, 'utf8');
        return importedComponents(text).some((c) => usesTrpc.has(c)) && !text.includes('TrpcProvider');
      })
      .map((p) => relative(SRC, p).split('\\').join('/'));
    expect(offenders).toEqual([]);
  });
});
