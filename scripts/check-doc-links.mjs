#!/usr/bin/env node
// scripts/check-doc-links.mjs — the docs rot guard. Walks the user-facing
// markdown (README, docs/, .github/) and verifies every relative link and
// image target exists. Anchors (#…) and absolute URLs are skipped. Zero-dep,
// CI-plain: exit 1 + the offender list. Run: npm run docs:check
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const ROOTS = ['README.md', 'CHANGELOG.md', 'docs', '.github'];
const LINK = /\[[^\]]*\]\(([^)#\s]+)(?:#[^)]*)?\)/g;
let bad = 0;

const walkMd = (dir) => {
  if (statSync(dir).isFile()) return dir.endsWith('.md') ? [dir] : [];
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() && !p.includes('node_modules') ? walkMd(p) : p.endsWith('.md') ? [p] : [];
  });
};

for (const root of ROOTS) {
  for (const f of walkMd(root)) {
    const base = dirname(f);
    for (const m of readFileSync(f, 'utf8').matchAll(LINK)) {
      const target = m[1];
      if (/^(https?:|mailto:|data:)/.test(target)) continue;
      if (!existsSync(normalize(join(base, target)))) {
        console.error(`broken: ${f} -> ${target}`);
        bad++;
      }
    }
  }
}
if (bad) {
  console.error(`${bad} broken link(s)`);
  process.exit(1);
}
console.log('docs links OK');
