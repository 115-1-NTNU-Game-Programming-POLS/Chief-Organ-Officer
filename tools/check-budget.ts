/**
 * Fails when the production build grows past its size budget, so a stray dependency or an embedded asset is noticed
 * in CI instead of by a player on a slow connection. Run after `vite build`.
 *
 *   node tools/check-budget.ts [dist]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Gzipped bytes allowed per file type. Three.js alone is about 150 kB gzipped; the script was 255 kB before the endgame forge, masteries and signed saves, and 274 kB before the prion and giant bacterium bosses; the limit moved with them. */
export const BUDGET: Readonly<Record<string, number>> = {
  '.js': 285 * 1024,
  '.css': 20 * 1024,
  '.html': 20 * 1024,
  /** Eight music files at 96 kbps, about 20.1 MB on 2026-12-13; they stream on demand, so they never block the first frame. */
  '.mp3': 20 * 1024 * 1024,
  /** The third-party license notices that Vite emits for the bundled dependencies (Three.js); under 1 kB on 2026-12-21. */
  '.md': 8 * 1024,
};

export interface Measure { file: string; kind: string; gzip: number }

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

export function measure(dist: string): Measure[] {
  return walk(dist).map((file) => ({ file, kind: extname(file), gzip: gzipSync(readFileSync(file)).length }));
}

/** Total gzipped size per kind, and a message for every kind over budget or not budgeted at all. */
export function overBudget(rows: readonly Measure[]): string[] {
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.kind, (totals.get(r.kind) ?? 0) + r.gzip);
  const problems: string[] = [];
  for (const [kind, size] of totals) {
    const limit = BUDGET[kind];
    if (limit === undefined) problems.push(`${kind} files are not budgeted (${(size / 1024).toFixed(1)} kB gzipped): add a budget or remove them`);
    else if (size > limit) problems.push(`${kind} is ${(size / 1024).toFixed(1)} kB gzipped, over the ${(limit / 1024).toFixed(0)} kB budget`);
  }
  return problems;
}

if (process.argv[1]?.endsWith('check-budget.ts')) {
  const dist = process.argv[2] ?? 'dist';
  const rows = measure(dist);
  if (rows.length === 0) {
    console.error(`no files in ${dist}; run the build first`);
    process.exit(1);
  }
  for (const r of rows) console.log(`${r.file.split(sep).join('/').padEnd(40)} ${(r.gzip / 1024).toFixed(1).padStart(7)} kB gzipped`);
  const problems = overBudget(rows);
  for (const p of problems) console.error(`budget: ${p}`);
  process.exit(problems.length > 0 ? 1 : 0);
}
