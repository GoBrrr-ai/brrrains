// tests/browser/manifest.test.js — the full-graph link check. The headless
// suite boots a DOM-free SUBSET of the manifest, so an import typo in a plugin
// only the browser loads (scenario, ui, render…) escapes every node gate —
// it bit the r10dr ship (simRandom imported from the wrong module; the
// headless world never loads scenario.js). This walks src/main.js's ACTUAL
// import list and resolves every specifier, then demands a plugin manifest
// (an `id`) from every plugins/* module.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const mainUrl = new URL('../../src/main.js', import.meta.url);
const mainSrc = readFileSync(mainUrl, 'utf8');
const specs = [...mainSrc.matchAll(/from\s+'(\.[^']+)'/g)].map((m) => m[1]);

test('manifest: main.js yields a real import graph', () => {
  assert.ok(specs.length >= 10, `only ${specs.length} relative imports parsed`);
});

test('manifest: every imported module resolves; plugins expose an id', async () => {
  for (const spec of specs) {
    const path = fileURLToPath(new URL(spec, mainUrl));
    let mod;
    try {
      mod = await import(pathToFileURL(path).href);
    } catch (err) {
      throw new Error(`manifest module fails to load: ${spec} — ${err.message}`);
    }
    if (spec.includes('/plugins/')) {
      const defs = Object.values(mod).filter((v) => v && typeof v === 'object' && v.id);
      assert.ok(defs.length > 0, `${spec} exports no plugin manifest (no id)`);
    }
  }
});
