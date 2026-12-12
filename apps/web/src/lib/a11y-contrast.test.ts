import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Regression guard for colour contrast (spec 0013, T-0802a). axe-core measured these combinations on
 * light surfaces below WCAG 1.4.3 (4.5:1). Replacements: slate-600, green-800, red-700, `bg-ai-strong`.
 * A file may keep a banned class only if it is listed in ALLOWED with the reason (e.g. a dark surface).
 */
const SRC = join(__dirname, '..');

const BANNED: { name: string; re: RegExp; use: string; allowed: Record<string, string> }[] = [
  {
    name: 'text-hub-slate-400 (2.4–2.6:1 on light backgrounds)', re: /text-hub-slate-400/, use: 'text-hub-slate-600',
    allowed: {
      'components/sidebar/index.tsx': 'dark sidebar surface (ink): slate-400 is 7+:1 there',
      'components/sidebar/account-menu.tsx': 'dark sidebar surface (ink)',
    },
  },
  { name: 'text-hub-slate-300 (1.3:1 on light backgrounds, even for inactive controls)', re: /text-hub-slate-300/, use: 'text-hub-slate-600', allowed: {} },
  { name: 'text-success (2.1:1 on its own tint)', re: /(?<![\w-])text-success(?![\w-])/, use: 'text-green-800', allowed: {} },
  { name: 'text-red-600 (4.4:1 on #F4F5F7)', re: /text-red-600/, use: 'text-red-700', allowed: {} },
  { name: 'bg-ai with white text (4.34:1)', re: /(?<![\w-])bg-ai(?![\w/-])/, use: 'bg-ai-strong', allowed: {} },
];

function* tsxFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* tsxFiles(p);
    else if (p.endsWith('.tsx')) yield p;
  }
}

describe('contrast regression guard', () => {
  const files = [...tsxFiles(SRC)].map((p) => ({ rel: relative(SRC, p).split('\\').join('/'), text: readFileSync(p, 'utf8') }));

  it('scans the source tree', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  for (const rule of BANNED) {
    it(`no ${rule.name} outside the allow-list (use ${rule.use})`, () => {
      const hits = files
        .filter((f) => rule.re.test(f.text) && !(f.rel in rule.allowed))
        .map((f) => f.rel);
      expect(hits).toEqual([]);
    });
    it(`allow-list for ${rule.name} has no stale entries`, () => {
      for (const rel of Object.keys(rule.allowed)) {
        const f = files.find((x) => x.rel === rel);
        expect(f && rule.re.test(f.text), `${rel} no longer uses the class: remove it from ALLOWED`).toBe(true);
      }
    });
  }
});
