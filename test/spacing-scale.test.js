import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// Brand rule: every margin, padding, and gap uses the spacing scale.
const scale = new Set([0, 1, 2, 3, 4, 8, 12, 16, 24, 32, 48, 72]);
const spacing = /(?:margin|padding|gap|row-gap|column-gap|scroll-margin-top)[a-z-]*\s*:\s*([^;}]*)/g;

function cssFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') && entry.name !== 'tokens.css' ? [path] : [];
  });
}

test('spacing uses only the brand scale', () => {
  const misses = [];
  for (const file of cssFiles('src')) {
    const css = readFileSync(file, 'utf8');
    for (const [, value] of css.matchAll(spacing)) {
      for (const [, px] of value.matchAll(/(?<![\d.])(\d+)px/g)) {
        const n = Number(px);
        if (n <= 140 && !scale.has(n)) misses.push(`${file}: ${value.trim()}`);
      }
    }
  }
  assert.deepEqual(misses, []);
});
