import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pages } from './pages-json.mjs';

test('the manual drawn on the landing page is the corpus the search reads', () => {
  const shown = JSON.parse(readFileSync(new URL('../public/pages.json', import.meta.url), 'utf8'));
  assert.deepEqual(shown, pages());
  assert.ok(shown.docs.some(d => d.file === 'guide / routing' && d.lines.some(([n, t]) => n === 305 && t.startsWith('Use braces to define optional segments in a route path.'))));
});
